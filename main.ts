import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_OUT_DIR = '/output';
const MAX_IMAGE_BYTES = 1_048_576;

function assertValidImagePayload(buf: Buffer): void {
  if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
    throw new Error(`Invalid entry.png size: ${buf.length} bytes`);
  }
  const isPng =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  const isJpeg =
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff;
  if (!isPng && !isJpeg) {
    throw new Error('entry.png must begin with a PNG or JPEG signature');
  }
}

function resolveOutputDir(): string {
  const configured = process.env.MAKEFUN_OUTPUT_DIR;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim();
  }
  return DEFAULT_OUT_DIR;
}

function writeEntryImage(): void {
  const outDir = resolveOutputDir();
  const sourceUrl = new URL('./entry.png', import.meta.url);
  const imageBytes = readFileSync(sourceUrl);
  assertValidImagePayload(imageBytes);

  mkdirSync(outDir, { recursive: true });
  const destination = path.join(outDir, 'entry.png');
  writeFileSync(destination, imageBytes, { mode: 0o644 });
}

writeEntryImage();
