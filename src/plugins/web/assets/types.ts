export interface ImageAsset {
  readonly url: string;
  readonly sourceUrl: string;
  readonly alt: string;
  readonly contentType: string;
  readonly bytes: number | null;
  readonly validation: "http" | "github-tree";
  readonly ocrText?: string;
}

export interface WebAssetsSuccess {
  readonly ok: true;
  readonly sourceUrl: string;
  readonly images: readonly ImageAsset[];
  readonly text?: string;
  readonly skipped: number;
}

export interface WebAssetsFailure {
  readonly ok: false;
  readonly sourceUrl: string;
  readonly error: string;
}

export type WebAssetsResult = WebAssetsSuccess | WebAssetsFailure;
