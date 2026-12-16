import type { FetchedPage } from "../types.js";

export type FetchQualityCode =
  | "challenge_page"
  | "insufficient_content";

export interface FetchQualityAssessment {
  readonly ok: boolean;
  readonly code: FetchQualityCode | null;
  readonly contentChars: number;
}

export interface LowQualityFetchCandidate {
  readonly page: FetchedPage;
  readonly providerId: string;
  readonly quality: FetchQualityAssessment;
}

const MIN_CONTENT_CHARS = 80;
const STRONG_SCAN_MAX_CHARS = 2000;
const WEAK_SCAN_MAX_CHARS = 1200;

const STRONG_CHALLENGE_PATTERNS: readonly RegExp[] = [
  /captcha/u,
  /verify (?:that )?you are (?:a )?human/u,
  /are you a robot/u,
  /checking your browser/u,
  /just a moment/u,
  /enable javascript/u,
  /javascript (?:is )?required/u,
  /please turn on javascript/u,
  /access denied/u,
  /request blocked/u,
  /unusual traffic/u,
  /too many requests/u,
  /安全验证/u,
  /人机验证/u,
  /滑块验证/u,
  /请输入验证码/u,
  /访问受限/u,
  /访问过于频繁/u,
  /请开启\s*javascript/u,
  /页面不存在/u,
  /内容不存在/u,
];

const WEAK_CHALLENGE_PATTERNS: readonly RegExp[] = [
  /log ?in to (?:continue|view|read)/u,
  /sign ?in to (?:continue|view|read)/u,
  /subscribe to (?:continue|read)/u,
  /paywall/u,
  /we value your privacy/u,
  /accept all cookies/u,
  /manage cookies/u,
  /cookie consent/u,
  /此网站使用\s*cookies?/u,
  /接受所有\s*cookie/u,
  /同意使用\s*cookie/u,
  /登录后(?:查看|继续|阅读)/u,
];

export function meaningfulCharCount(content: string): number {
  return content.replace(/\s+/gu, "").length;
}

export function assessFetchedPageQuality(
  page: Pick<FetchedPage, "title" | "content">,
): FetchQualityAssessment {
  const contentChars = meaningfulCharCount(page.content);
  const scanText =
    `${page.title}\n${page.content}`
      .slice(0, STRONG_SCAN_MAX_CHARS)
      .toLowerCase();
  const strongChallenge =
    contentChars < STRONG_SCAN_MAX_CHARS &&
    STRONG_CHALLENGE_PATTERNS.some((pattern) => pattern.test(scanText));
  const weakChallenge =
    contentChars < WEAK_SCAN_MAX_CHARS &&
    WEAK_CHALLENGE_PATTERNS.some((pattern) =>
      pattern.test(scanText.slice(0, WEAK_SCAN_MAX_CHARS)),
    );

  if (strongChallenge || weakChallenge) {
    return {
      ok: false,
      code: "challenge_page",
      contentChars,
    };
  }

  if (contentChars < MIN_CONTENT_CHARS) {
    return {
      ok: false,
      code: "insufficient_content",
      contentChars,
    };
  }

  return {
    ok: true,
    code: null,
    contentChars,
  };
}

function lowQualityRank(assessment: FetchQualityAssessment): number {
  return assessment.code === "challenge_page" ? 0 : 1;
}

export function isBetterLowQuality(
  candidate: FetchQualityAssessment,
  current: FetchQualityAssessment | undefined,
): boolean {
  if (current === undefined) {
    return true;
  }

  const rankDifference =
    lowQualityRank(candidate) - lowQualityRank(current);

  if (rankDifference !== 0) {
    return rankDifference > 0;
  }

  return candidate.contentChars > current.contentChars;
}
