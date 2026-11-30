import type {
  Claim,
  SourceDocument,
} from "../evidence/index.js";
import type { TimelineEvent } from "../timeline/index.js";

export interface ResearchReportInput {
  readonly title: string;
  readonly question: string;
  readonly summary: string;
  readonly claims: readonly Claim[];
  readonly events: readonly TimelineEvent[];
  readonly sources: readonly SourceDocument[];
}

export function renderResearchMarkdown(
  report: ResearchReportInput,
): string {
  const sourceLines = report.sources.map(
    (source) => `- [${source.id}] ${source.title} ${source.url}`,
  );
  const claimLines = report.claims.map(
    (claim) =>
      `- ${claim.text} (${claim.classification}, confidence=${claim.confidence.toFixed(2)}, evidence=${claim.evidenceIds.join(", ") || "none"})`,
  );
  const timelineLines = report.events.map(
    (event) =>
      `- ${event.occurredAt} · ${event.title}: ${event.description} [${event.sourceIds.join(", ")}]`,
  );

  return [
    `# ${report.title}`,
    "",
    `研究问题：${report.question}`,
    "",
    "## 摘要",
    "",
    report.summary,
    "",
    "## 结论",
    "",
    ...(claimLines.length === 0 ? ["暂无结论。"] : claimLines),
    "",
    "## 时间线",
    "",
    ...(timelineLines.length === 0 ? ["暂无时间线。"] : timelineLines),
    "",
    "## 来源",
    "",
    ...(sourceLines.length === 0 ? ["暂无来源。"] : sourceLines),
    "",
  ].join("\n");
}
