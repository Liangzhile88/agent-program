import { describe, expect, it } from "vitest";

import {
  assessFetchedPageQuality,
  isBetterLowQuality,
} from "../../../src/plugins/web/index.js";

describe("fetched page quality", () => {
  it("accepts a normal page with enough content", () => {
    const assessment = assessFetchedPageQuality({
      title: "Article",
      content:
        "This is a normal article with enough meaningful text to be useful. ".repeat(
          2,
        ),
    });

    expect(assessment.ok).toBe(true);
    expect(assessment.code).toBeNull();
    expect(assessment.contentChars).toBeGreaterThan(80);
  });

  it("flags a short challenge page", () => {
    const assessment = assessFetchedPageQuality({
      title: "Just a moment...",
      content: "Verify you are human to continue. CAPTCHA required.",
    });

    expect(assessment).toMatchObject({
      ok: false,
      code: "challenge_page",
    });
  });

  it("flags Chinese verification pages", () => {
    const assessment = assessFetchedPageQuality({
      title: "安全验证",
      content: "请完成人机验证后继续访问。",
    });

    expect(assessment).toMatchObject({
      ok: false,
      code: "challenge_page",
    });
  });

  it("flags short normal pages as insufficient content", () => {
    const assessment = assessFetchedPageQuality({
      title: "Short",
      content: "Too little text.",
    });

    expect(assessment).toMatchObject({
      ok: false,
      code: "insufficient_content",
    });
  });

  it("flags cookie walls and login walls", () => {
    const cookieWall = assessFetchedPageQuality({
      title: "Cookie consent",
      content:
        "We value your privacy. Accept all cookies to continue reading this page.",
    });
    const loginWall = assessFetchedPageQuality({
      title: "Members only",
      content:
        "This article is for members. Please log in to continue reading and view the full text.",
    });

    expect(cookieWall).toMatchObject({
      ok: false,
      code: "challenge_page",
    });
    expect(loginWall).toMatchObject({
      ok: false,
      code: "challenge_page",
    });
  });

  it("does not flag long pages that mention cookies or captcha", () => {
    const content = `An article about captcha systems and cookie consent. ${"Body text. ".repeat(500)}`;
    const assessment = assessFetchedPageQuality({
      title: "Article",
      content,
    });

    expect(assessment.ok).toBe(true);
    expect(assessment.code).toBeNull();
  });

  it("prefers a non-challenge page over a longer challenge page", () => {
    const challenge = {
      ok: false,
      code: "challenge_page" as const,
      contentChars: 500,
    };
    const short = {
      ok: false,
      code: "insufficient_content" as const,
      contentChars: 10,
    };

    expect(isBetterLowQuality(short, challenge)).toBe(true);
    expect(isBetterLowQuality(challenge, short)).toBe(false);
    expect(isBetterLowQuality({ ...short, contentChars: 20 }, short)).toBe(
      true,
    );
  });
});
