import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const OCR_TIMEOUT_MS = 20_000;
const MAX_OCR_OUTPUT_BYTES = 8 * 1024 * 1024;
const MAX_OCR_CHARS = 4000;

export function detectImageExtension(
  bytes: Uint8Array,
): string | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return "gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return "bmp";
  }
  return null;
}

async function runTesseract(
  input: string,
  pageSegmentationMode: number,
): Promise<string> {
  const { stdout } = await execFileAsync(
    "tesseract",
    [
      input,
      "stdout",
      "-l",
      "chi_sim+eng",
      "--psm",
      String(pageSegmentationMode),
    ],
    {
      timeout: OCR_TIMEOUT_MS,
      maxBuffer: MAX_OCR_OUTPUT_BYTES,
    },
  );
  return stdout
    .replace(/\r\n/gu, "\n")
    .replace(/[ \t]+\n/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

export async function ocrImageBytes(
  bytes: Uint8Array,
): Promise<string | null> {
  if (bytes.byteLength === 0) return null;
  const extension = detectImageExtension(bytes);
  if (extension === null) return null;

  let directory: string | null = null;
  try {
    directory = await mkdtemp(join(tmpdir(), "dsh-ocr-"));
    const input = join(directory, `image.${extension}`);
    await writeFile(input, bytes);
    let text = await runTesseract(input, 4);
    if (text.length === 0) {
      text = await runTesseract(input, 11);
    }
    if (text.length === 0) return null;
    return text.length > MAX_OCR_CHARS ? text.slice(0, MAX_OCR_CHARS) : text;
  } catch {
    return null;
  } finally {
    if (directory !== null) {
      await rm(directory, { recursive: true, force: true }).catch(
        () => {},
      );
    }
  }
}
