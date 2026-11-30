export interface SourceDocument {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly retrievedAt: string;
  readonly publishedAt: string | null;
  readonly contentHash: string;
  readonly text: string;
}
