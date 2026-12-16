export {
  extractEvidenceDateClues,
  mergeEvidenceDateClues,
  normalizeEvidenceDate,
  type EvidenceDateClue,
} from "./evidence-date.js";
export {
  buildRuntimeDatePrompt,
  resolveRuntimeDate,
  type RuntimeDateInfo,
} from "./runtime-date.js";
export {
  buildAttachmentStrategyPrompt,
  buildCountStrategyPrompt,
  buildCutoffDateStrategyPrompt,
  buildOriginStrategyPrompt,
  buildQuestionStrategyPrompt,
  classifyQuestion,
  extractAttachmentImages,
  extractCutoffDate,
  hasAttachments,
  isCountQuestion,
  isOriginQuestion,
  type QuestionKind,
  type QuestionProfile,
} from "./question-policy.js";
