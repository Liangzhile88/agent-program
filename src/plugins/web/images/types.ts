export interface ImageSearchRequest {
  readonly query: string;
  readonly limit: number;
}

export interface ImageSearchHit {
  readonly providerId: string;
  readonly imageUrl: string;
  readonly thumbnailUrl: string | null;
  readonly pageUrl: string | null;
  readonly title: string;
  readonly width: number | null;
  readonly height: number | null;
}

export interface ImageSearchProvider {
  readonly id: string;
  readonly label: string;
  search(
    request: ImageSearchRequest,
    signal?: AbortSignal,
  ): Promise<readonly ImageSearchHit[]>;
}
