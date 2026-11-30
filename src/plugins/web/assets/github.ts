interface GitHubTreeEntry {
  readonly path?: string;
  readonly type?: string;
}

interface GitHubTreeResponse {
  readonly tree?: readonly GitHubTreeEntry[];
  readonly truncated?: boolean;
}

type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface GitHubImageCandidate {
  readonly url: string;
  readonly alt: string;
  readonly contentType: string;
}

export interface GitHubAssetRequest {
  readonly owner: string;
  readonly repo: string;
  readonly branch?: string;
  readonly path?: string;
}

const IMAGE_EXTENSION = /\.(?:avif|gif|jpe?g|png|svg|webp)$/iu;

function contentType(path: string): string {
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".gif")) return "image/gif";
  if (path.endsWith(".avif")) return "image/avif";
  if (path.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export function parseGitHubAssetUrl(value: string): GitHubAssetRequest | null {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.hostname !== "github.com") return null;
  const parts = url.pathname.split("/").filter((part) => part.length > 0);
  if (parts.length < 2) return null;
  const [owner, repo, mode, branch, ...pathParts] = parts;
  if (owner === undefined || repo === undefined) return null;

  if (mode === "tree" && branch !== undefined) {
    return {
      owner,
      repo,
      branch,
      path: pathParts.join("/"),
    };
  }

  return { owner, repo };
}

async function githubJson<T>(
  url: string,
  token: string | undefined,
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "agent-program",
      ...(token === undefined
        ? {}
        : { Authorization: `Bearer ${token}` }),
    },
    signal:
      signal === undefined
        ? AbortSignal.timeout(20_000)
        : AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });

  if (!response.ok) {
    throw new Error(`GitHub API HTTP ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function listGitHubImages(
  request: GitHubAssetRequest,
  token: string | undefined,
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GitHubImageCandidate[]> {
  let branch = request.branch;
  if (branch === undefined) {
    const repo = await githubJson<{ default_branch?: string }>(
      `https://api.github.com/repos/${request.owner}/${request.repo}`,
      token,
      signal,
      fetchImpl,
    );
    branch = repo.default_branch ?? "main";
  }

  const tree = await githubJson<GitHubTreeResponse>(
    `https://api.github.com/repos/${request.owner}/${request.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    token,
    signal,
    fetchImpl,
  );
  const prefix = request.path?.replace(/^\/+|\/+$/gu, "") ?? "";
  return (tree.tree ?? []).flatMap((entry) => {
    const path = entry.path;
    if (
      entry.type !== "blob" ||
      path === undefined ||
      !IMAGE_EXTENSION.test(path) ||
      (prefix.length > 0 && !path.startsWith(prefix))
    ) {
      return [];
    }

    const encodedPath = path
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");
    return [
      {
        url: `https://raw.githubusercontent.com/${request.owner}/${request.repo}/${encodeURIComponent(branch)}/${encodedPath}`,
        alt: path.split("/").at(-1) ?? path,
        contentType: contentType(path.toLowerCase()),
      },
    ];
  });
}
