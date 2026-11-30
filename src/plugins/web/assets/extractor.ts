import { getAttribute } from "../../../utils/html.js";

interface ImageCandidate {
  readonly url: string;
  readonly alt: string;
}

function normalizeUrl(raw: string, baseUrl: string): string | null {
  const value = raw.trim().replaceAll("&amp;", "&");

  if (
    value.length === 0 ||
    value.startsWith("data:") ||
    value.startsWith("javascript:")
  ) {
    return null;
  }

  try {
    const url = new URL(value, baseUrl);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function srcsetUrls(value: string): string[] {
  return value.split(",").flatMap((entry) => {
    const url = entry.trim().split(/\s+/u)[0];
    return url === undefined ? [] : [url];
  });
}

export function extractImageCandidates(
  html: string,
  baseUrl: string,
): ImageCandidate[] {
  const candidates: ImageCandidate[] = [];

  for (const match of html.matchAll(/<img\b[^>]*>/giu)) {
    const tag = match[0];
    const alt = getAttribute(tag, "alt") ?? "";
    for (const attribute of ["src", "data-src", "data-original"]) {
      const value = getAttribute(tag, attribute);
      const url = value === null ? null : normalizeUrl(value, baseUrl);
      if (url !== null) candidates.push({ url, alt });
    }

    const srcset = getAttribute(tag, "srcset");
    if (srcset !== null) {
      for (const value of srcsetUrls(srcset)) {
        const url = normalizeUrl(value, baseUrl);
        if (url !== null) candidates.push({ url, alt });
      }
    }
  }

  for (const match of html.matchAll(/<meta\b[^>]*>/giu)) {
    const tag = match[0];
    const property =
      getAttribute(tag, "property") ?? getAttribute(tag, "name");
    if (property?.toLowerCase() !== "og:image") continue;
    const value = getAttribute(tag, "content");
    const url = value === null ? null : normalizeUrl(value, baseUrl);
    if (url !== null) candidates.push({ url, alt: "og:image" });
  }

  for (const match of html.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"\s]+))\s*\)/giu)) {
    const value = match[1] ?? match[2] ?? match[3];
    const url = value === undefined ? null : normalizeUrl(value, baseUrl);
    if (url !== null) candidates.push({ url, alt: "" });
  }

  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (seen.has(candidate.url)) return false;
    seen.add(candidate.url);
    return true;
  });
}
