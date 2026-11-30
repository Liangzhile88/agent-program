export type AssetKind =
  | "image"
  | "stylesheet"
  | "script"
  | "font"
  | "other";

export interface SnapshotAsset {
  readonly url: string;
  readonly file: string;
  readonly kind: AssetKind;
  readonly contentType: string;
  readonly bytes: number;
}

export interface SnapshotFailure {
  readonly url: string;
  readonly error: string;
}

export interface SnapshotResult {
  readonly sourceUrl: string;
  readonly htmlPath: string;
  readonly assetsDir: string;
  readonly manifestPath: string;
  readonly assets: SnapshotAsset[];
  readonly failures: SnapshotFailure[];
}

export interface SnapshotOptions {
  readonly outputDir: string;
  readonly extraImageUrls?: readonly string[];
}
