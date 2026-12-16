export interface DirectFetchResponse {
  readonly finalUrl: string;
  readonly status: number;
  readonly contentType: string;
  readonly text: string;
}
