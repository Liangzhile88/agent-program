import type { SourceDocument } from "../../core/evidence/index.js";
import type { ResearchScope } from "../../core/scope/index.js";

export interface SourceSearchRequest {
  readonly query: string;
  readonly scope: ResearchScope;
  readonly limit: number;
}

export interface SourceAdapter {
  readonly id: string;
  readonly label: string;
  readonly search: (
    request: SourceSearchRequest,
  ) => Promise<readonly SourceDocument[]>;
}
