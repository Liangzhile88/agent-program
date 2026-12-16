export type SafeUrlResult =
  | { readonly ok: true; readonly url: URL }
  | { readonly ok: false; readonly reason: string };

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".").map((part) => Number(part));

  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) {
    return true;
  }

  const [a = 0, b = 0] = parts;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export function isPrivateHostname(rawHostname: string): boolean {
  const hostname = rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/gu, "")
    .split("%")[0] ?? "";

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".lan")
  ) {
    return true;
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/u.test(hostname)) {
    return isPrivateIpv4(hostname);
  }

  if (hostname.includes(":")) {
    if (
      hostname === "::" ||
      hostname === "::1" ||
      /^f[cd]/iu.test(hostname) ||
      /^fe[89ab]/iu.test(hostname)
    ) {
      return true;
    }

    if (hostname.startsWith("::ffff:")) {
      return isPrivateIpv4(hostname.slice("::ffff:".length));
    }
  }

  return false;
}

export function safeFetchUrl(
  value: string,
  baseUrl?: string,
): SafeUrlResult {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return { ok: false, reason: "URL 为空。" };
  }

  let parsed: URL;

  try {
    parsed = baseUrl === undefined ? new URL(trimmed) : new URL(trimmed, baseUrl);
  } catch {
    return { ok: false, reason: `URL 无效：${trimmed}` };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "URL 必须使用 http 或 https。" };
  }

  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return { ok: false, reason: "URL 不能包含用户名或密码。" };
  }

  if (isPrivateHostname(parsed.hostname)) {
    return { ok: false, reason: "URL 不能指向本地或内网地址。" };
  }

  return { ok: true, url: parsed };
}
