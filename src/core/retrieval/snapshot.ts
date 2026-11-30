import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import type {
  AssetKind,
  SnapshotAsset,
  SnapshotFailure,
  SnapshotOptions,
  SnapshotResult,
} from "../../attachment/index.js";
import { mapWithConcurrency } from "../../utils/concurrency.js";
import {
  decodeHtmlUrl,
  getAttribute,
  injectIntoHead,
} from "../../utils/html.js";
import { loadConfig, type ProjectConfig } from "../config/index.js";

const IMAGE_EXTENSIONS = new Set([
  ".avif",
  ".gif",
  ".ico",
  ".jpeg",
  ".jpg",
  ".png",
  ".svg",
  ".webp",
]);
const FONT_EXTENSIONS = new Set([
  ".eot",
  ".otf",
  ".ttf",
  ".woff",
  ".woff2",
]);
const SKIPPED_HOSTS = new Set([
  "cpro.baidu.com",
  "googleads.g.doubleclick.net",
  "hm.baidu.com",
  "pos.baidu.com",
  "www.google-analytics.com",
  "www.googletagmanager.com",
]);

interface AssetCandidate {
  readonly url: string;
  readonly kind: AssetKind;
}

interface DownloadedAsset extends AssetCandidate {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly file: string;
}

interface FetchResult {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

function normalizeContentType(value: string | null): string {
  return value?.split(";")[0]?.trim().toLowerCase() ?? "";
}

function kindFromContentType(contentType: string): AssetKind | null {
  if (contentType.startsWith("image/")) {
    return "image";
  }

  if (contentType === "text/css") {
    return "stylesheet";
  }

  if (
    contentType === "application/javascript" ||
    contentType === "text/javascript"
  ) {
    return "script";
  }

  if (contentType.startsWith("font/")) {
    return "font";
  }

  return null;
}

function kindFromUrl(url: string): AssetKind {
  let pathname: string;

  try {
    pathname = new URL(url, "https://local.invalid/").pathname;
  } catch {
    return "other";
  }

  const extension = extname(pathname).toLowerCase();

  if (IMAGE_EXTENSIONS.has(extension)) {
    return "image";
  }

  if (extension === ".css") {
    return "stylesheet";
  }

  if (extension === ".js" || extension === ".mjs") {
    return "script";
  }

  if (FONT_EXTENSIONS.has(extension)) {
    return "font";
  }

  return "other";
}

function isSkippedUrl(url: string): boolean {
  const hostname = new URL(url).hostname;
  return [...SKIPPED_HOSTS].some(
    (skipped) => hostname === skipped || hostname.endsWith(`.${skipped}`),
  );
}

function toAbsoluteUrl(rawUrl: string, baseUrl: string): string | null {
  const value = decodeHtmlUrl(rawUrl);

  if (
    value.length === 0 ||
    value.startsWith("#") ||
    value.startsWith("data:") ||
    value.startsWith("javascript:") ||
    value.includes('"') ||
    value.includes("'") ||
    value.includes("\\")
  ) {
    return null;
  }

  try {
    const url = new URL(value, baseUrl);
    url.hash = "";

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

function addCandidate(
  candidates: Map<string, AssetKind>,
  rawUrl: string,
  baseUrl: string,
  kind: AssetKind,
): void {
  const url = toAbsoluteUrl(rawUrl, baseUrl);

  if (url !== null && !isSkippedUrl(url)) {
    candidates.set(url, kind);
  }
}

function addSrcset(
  candidates: Map<string, AssetKind>,
  srcset: string,
  baseUrl: string,
): void {
  for (const entry of srcset.split(",")) {
    const candidate = entry.trim().split(/\s+/u)[0];

    if (candidate !== undefined) {
      addCandidate(candidates, candidate, baseUrl, "image");
    }
  }
}

function extractImageUrls(text: string): string[] {
  const pattern =
    /(?:https?:)?\/\/[^\s"'<>()[\]\\]+?\.(?:avif|gif|jpe?g|png|svg|webp)(?:\?[^\s"'<>()[\]\\]*)?/giu;
  return [...text.matchAll(pattern)].flatMap((match) =>
    match[0] === undefined ? [] : [match[0]],
  );
}

function collectHtmlCandidates(
  html: string,
  pageUrl: string,
): Map<string, AssetKind> {
  const candidates = new Map<string, AssetKind>();
  const tagPattern = /<(img|script|link|source|video|audio)\b[^>]*>/giu;

  for (const match of html.matchAll(tagPattern)) {
    const tag = match[0];
    const tagName = match[1]?.toLowerCase();

    if (tagName === undefined) {
      continue;
    }

    if (tagName === "img") {
      const src = getAttribute(tag, "src");
      const dataSrc = getAttribute(tag, "data-src");
      const srcset = getAttribute(tag, "srcset");

      if (src !== null) {
        addCandidate(candidates, src, pageUrl, "image");
      }

      if (dataSrc !== null) {
        addCandidate(candidates, dataSrc, pageUrl, "image");
      }

      if (srcset !== null) {
        addSrcset(candidates, srcset, pageUrl);
      }

      continue;
    }

    if (tagName === "script") {
      const src = getAttribute(tag, "src");

      if (src !== null) {
        addCandidate(candidates, src, pageUrl, "script");
      }

      continue;
    }

    if (tagName === "link") {
      const href = getAttribute(tag, "href");
      const rel = getAttribute(tag, "rel")?.toLowerCase() ?? "";

      if (href === null) {
        continue;
      }

      if (rel.includes("stylesheet")) {
        addCandidate(candidates, href, pageUrl, "stylesheet");
      } else if (rel.includes("icon")) {
        addCandidate(candidates, href, pageUrl, "image");
      }

      continue;
    }

    if (tagName === "source") {
      const src = getAttribute(tag, "src");
      const srcset = getAttribute(tag, "srcset");

      if (src !== null) {
        addCandidate(candidates, src, pageUrl, kindFromUrl(src));
      }

      if (srcset !== null) {
        addSrcset(candidates, srcset, pageUrl);
      }

      continue;
    }

    if (tagName === "video") {
      const src = getAttribute(tag, "src");
      const poster = getAttribute(tag, "poster");

      if (src !== null) {
        addCandidate(candidates, src, pageUrl, kindFromUrl(src));
      }

      if (poster !== null) {
        addCandidate(candidates, poster, pageUrl, "image");
      }

      continue;
    }

    const src = getAttribute(tag, "src");

    if (src !== null) {
      addCandidate(candidates, src, pageUrl, kindFromUrl(src));
    }
  }

  for (const imageUrl of extractImageUrls(html)) {
    addCandidate(candidates, imageUrl, pageUrl, "image");
  }

  for (const [url] of collectCssCandidates(html, pageUrl)) {
    if (new URL(url).pathname.endsWith(".css")) {
      candidates.set(url, "stylesheet");
    } else {
      candidates.set(url, kindFromUrl(url));
    }
  }

  return candidates;
}

function collectCssCandidates(
  css: string,
  cssUrl: string,
): Map<string, AssetKind> {
  const candidates = new Map<string, AssetKind>();
  const urlPattern =
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/giu;

  for (const match of css.matchAll(urlPattern)) {
    const rawUrl = match[1] ?? match[2] ?? match[3];

    if (rawUrl !== undefined) {
      addCandidate(candidates, rawUrl, cssUrl, kindFromUrl(rawUrl));
    }
  }

  const importPattern =
    /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^)\s;]+))/giu;

  for (const match of css.matchAll(importPattern)) {
    const rawUrl = match[1] ?? match[2] ?? match[3];

    if (rawUrl !== undefined) {
      addCandidate(candidates, rawUrl, cssUrl, "stylesheet");
    }
  }

  return candidates;
}

function extensionFromContentType(contentType: string): string {
  const extensions: Record<string, string> = {
    "font/otf": ".otf",
    "font/ttf": ".ttf",
    "font/woff": ".woff",
    "font/woff2": ".woff2",
    "image/avif": ".avif",
    "image/gif": ".gif",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/svg+xml": ".svg",
    "image/webp": ".webp",
    "text/css": ".css",
    "text/javascript": ".js",
  };

  return extensions[contentType] ?? "";
}

function createFileName(
  url: string,
  kind: AssetKind,
  contentType: string,
): string {
  const parsed = new URL(url);
  const pathExtension = extname(parsed.pathname).toLowerCase();
  const validPathExtension = /^\.[a-z0-9]{1,8}$/u.test(pathExtension)
    ? pathExtension
    : "";
  const extension = validPathExtension || extensionFromContentType(contentType);
  const rawStem = basename(parsed.pathname, pathExtension);
  const stem =
    rawStem
      .replace(/[^a-zA-Z0-9._-]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 60) || "asset";
  const hash = createHash("sha256").update(url).digest("hex").slice(0, 10);
  const prefix = kind === "stylesheet" ? "style" : kind;

  return `${prefix}-${stem}-${hash}${extension}`;
}

async function fetchResource(
  url: string,
  referer: string,
  config: ProjectConfig,
): Promise<FetchResult> {
  const response = await fetch(url, {
    headers: {
      Accept: "*/*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Referer: referer,
      "User-Agent": config.userAgent,
    },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: normalizeContentType(response.headers.get("content-type")),
  };
}

function addReplacement(
  replacements: Map<string, string>,
  remoteUrl: string,
  localPath: string,
): void {
  replacements.set(remoteUrl, localPath);
  replacements.set(remoteUrl.replaceAll("&", "&amp;"), localPath);

  const parsed = new URL(remoteUrl);
  const protocolRelative = `//${parsed.host}${parsed.pathname}${parsed.search}`;
  replacements.set(protocolRelative, localPath);
  replacements.set(protocolRelative.replaceAll("&", "&amp;"), localPath);
}

function rewriteHtml(html: string, replacements: Map<string, string>): string {
  const sorted = [...replacements.entries()].sort(
    ([left], [right]) => right.length - left.length,
  );
  let rewritten = html;

  for (const [from, to] of sorted) {
    rewritten = rewritten.split(from).join(to);
  }

  return rewritten.replace(
    /<img\b([^>]*?)\bdata-src\s*=\s*"([^"]+)"([^>]*)>/giu,
    (tag, before: string, dataSrc: string, after: string) => {
      if (/\bsrc\s*=/iu.test(tag)) {
        return tag;
      }

      return `<img${before} src="${dataSrc}" data-src="${dataSrc}"${after}>`;
    },
  );
}

function rewriteCss(
  css: string,
  cssUrl: string,
  replacements: Map<string, string>,
): string {
  const localPath = (rawUrl: string): string | null => {
    const absoluteUrl = toAbsoluteUrl(rawUrl, cssUrl);

    if (absoluteUrl === null) {
      return null;
    }

    const replacement = replacements.get(absoluteUrl);
    return replacement?.replace(/^assets\//u, "") ?? null;
  };

  return css
    .replace(
      /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/giu,
      (match, doubleQuoted?: string, singleQuoted?: string, bare?: string) => {
        const rawUrl = doubleQuoted ?? singleQuoted ?? bare;

        if (rawUrl === undefined) {
          return match;
        }

        const rewritten = localPath(rawUrl);
        return rewritten === null ? match : `url("${rewritten}")`;
      },
    )
    .replace(
      /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^)\s;]+))/giu,
      (match, doubleQuoted?: string, singleQuoted?: string, bare?: string) => {
        const rawUrl = doubleQuoted ?? singleQuoted ?? bare;

        if (rawUrl === undefined) {
          return match;
        }

        const rewritten = localPath(rawUrl);
        return rewritten === null ? match : `@import "${rewritten}"`;
      },
    );
}

function injectOfflineMetadata(html: string, sourceUrl: string): string {
  const csp =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'self\' data: blob:; img-src \'self\' data: blob:; media-src \'self\' data: blob:; style-src \'self\' \'unsafe-inline\'; script-src \'self\' \'unsafe-inline\'; font-src \'self\' data:; connect-src \'none\';">';
  const comment = `<!-- Offline snapshot of ${sourceUrl} saved at ${new Date().toISOString()} -->`;
  const injection = `${comment}\n${csp}`;

  return injectIntoHead(html, injection);
}

export async function snapshotPage(
  pageUrl: string,
  options: SnapshotOptions,
  config: ProjectConfig = loadConfig(),
): Promise<SnapshotResult> {
  const page = await fetchResource(pageUrl, pageUrl, config);
  const html = new TextDecoder().decode(page.bytes);
  const candidates = collectHtmlCandidates(html, pageUrl);

  for (const imageUrl of options.extraImageUrls ?? []) {
    addCandidate(candidates, imageUrl, pageUrl, "image");
  }

  const seen = new Set<string>();
  const downloaded: DownloadedAsset[] = [];
  const failures: SnapshotFailure[] = [];
  let pending: AssetCandidate[] = [...candidates.entries()].map(
    ([url, kind]) => ({ url, kind }),
  );

  while (pending.length > 0) {
    const batch = pending.filter((candidate) => !seen.has(candidate.url));
    pending = [];

    for (const candidate of batch) {
      seen.add(candidate.url);
    }

    const results = await mapWithConcurrency(
      batch,
      config.snapshotConcurrency,
      async (candidate) => {
        try {
          const resource = await fetchResource(
            candidate.url,
            pageUrl,
            config,
          );
          const actualKind =
            kindFromContentType(resource.contentType) ?? candidate.kind;

          return {
            candidate,
            resource,
            actualKind,
            error: null,
          };
        } catch (error) {
          return {
            candidate,
            resource: null,
            actualKind: candidate.kind,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      },
    );

    for (const result of results) {
      if (result.resource === null) {
        failures.push({
          url: result.candidate.url,
          error: result.error,
        });
        continue;
      }

      const asset: DownloadedAsset = {
        url: result.candidate.url,
        kind: result.actualKind,
        bytes: result.resource.bytes,
        contentType: result.resource.contentType,
        file: createFileName(
          result.candidate.url,
          result.actualKind,
          result.resource.contentType,
        ),
      };
      downloaded.push(asset);

      if (asset.kind === "stylesheet") {
        const css = new TextDecoder().decode(asset.bytes);

        for (const [url, kind] of collectCssCandidates(css, asset.url)) {
          if (!seen.has(url)) {
            pending.push({ url, kind });
          }
        }
      }
    }
  }

  const assetsDir = join(options.outputDir, "assets");
  const htmlPath = join(options.outputDir, "index.html");
  const manifestPath = join(options.outputDir, "assets.json");
  const replacements = new Map<string, string>();

  await mkdir(options.outputDir, { recursive: true });
  await rm(assetsDir, { recursive: true, force: true });
  await mkdir(assetsDir, { recursive: true });

  for (const asset of downloaded) {
    addReplacement(replacements, asset.url, `assets/${asset.file}`);
  }

  for (const asset of downloaded) {
    const filePath = join(assetsDir, asset.file);

    if (asset.kind === "stylesheet") {
      const css = new TextDecoder().decode(asset.bytes);
      await writeFile(
        filePath,
        rewriteCss(css, asset.url, replacements),
        "utf8",
      );
    } else {
      await writeFile(filePath, asset.bytes);
    }
  }

  const snapshotHtml = injectOfflineMetadata(
    rewriteHtml(html, replacements),
    pageUrl,
  );
  const manifest: SnapshotAsset[] = downloaded.map((asset) => ({
    url: asset.url,
    file: `assets/${asset.file}`,
    kind: asset.kind,
    contentType: asset.contentType,
    bytes: asset.bytes.byteLength,
  }));

  await writeFile(htmlPath, snapshotHtml, "utf8");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return {
    sourceUrl: pageUrl,
    htmlPath,
    assetsDir,
    manifestPath,
    assets: manifest,
    failures,
  };
}
