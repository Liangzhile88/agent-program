export interface FetchRequest {
  readonly url: string;
}

export interface FetchedPage {
  readonly providerId: string;
  readonly url: string;
  readonly title: string;
  readonly content: string;
}

export interface FetchCapabilities {
  readonly maxUrlLength: number;
  readonly returnsMarkdown: boolean;
}

export interface FetchProvider {
  readonly id: string;
  readonly label: string;
  readonly capabilities: FetchCapabilities;
  fetch(
    request: FetchRequest,
    signal?: AbortSignal,
  ): Promise<FetchedPage>;
}
