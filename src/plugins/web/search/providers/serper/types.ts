export interface SerperOrganicResult {
  readonly title?: string;
  readonly link?: string;
  readonly snippet?: string;
  readonly position?: number;
  readonly date?: string;
}

export interface SerperSearchResponse {
  readonly organic?: readonly SerperOrganicResult[];
}

export interface SerperSearchRequestBody {
  readonly q: string;
  readonly num: number;
  readonly gl?: string;
  readonly hl?: string;
}
