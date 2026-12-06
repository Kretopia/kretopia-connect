// Private files for the booking workflow: a client's payment proof and the merchant's own QRIS image.
//
// A file is NEVER trusted for what it says it is. This module looks at the bytes: the real type must be one of three still-image formats
// (JPEG, PNG, WebP), must match the type the caller declared, must be under a size cap, and must be well formed. It then REBUILDS the file
// without the parts that carry personal or hidden data (camera and GPS metadata, XMP, comments, text chunks, embedded colour profiles) and
// without anything after the image ends (so a file cannot hide a second payload behind a valid picture). Everything else is refused:
// SVG, HTML, PDF, GIF, HEIC, archives, scripts, empty or truncated files, and pictures large enough to be a decompression bomb.
//
// Pure functions over bytes, no dependency, so the same code is tested in the app's test run and runs unchanged in the edge function.

export type ImageKind = "jpeg" | "png" | "webp";

export const MIME_OF: Record<ImageKind, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export const EXT_OF: Record<ImageKind, string> = { jpeg: "jpg", png: "png", webp: "webp" };

/** A client's proof of payment (a phone screenshot or a bank receipt photo). */
export const MAX_PROOF_BYTES = 4 * 1024 * 1024;
/** The merchant's QRIS image. */
export const MAX_QRIS_BYTES = 1536 * 1024;
const MAX_SIDE = 12000;
const MAX_PIXELS = 50_000_000;

export type FileRefusalCode = "empty" | "too_large" | "bad_encoding" | "unsupported_type" | "type_mismatch" | "corrupt" | "too_many_pixels" | "animated";
export interface CheckedImage { kind: ImageKind; mime: string; ext: string; bytes: Uint8Array; width: number; height: number; originalBytes: number; removed: string[] }
export type FileCheck = { ok: true; file: CheckedImage } | { ok: false; code: FileRefusalCode; error: string };

const REFUSALS: Record<FileRefusalCode, string> = {
  empty: "The file is empty.",
  too_large: "That file is too large.",
  bad_encoding: "The file could not be read.",
  unsupported_type: "Use a JPEG, PNG or WebP image.",
  type_mismatch: "The file is not the type it says it is. Use a JPEG, PNG or WebP image.",
  corrupt: "That image looks damaged. Try another one.",
  too_many_pixels: "That image is too large. Use a smaller screenshot or photo.",
  animated: "Use a still image, not an animation.",
};
const refuse = (code: FileRefusalCode): FileCheck => ({ ok: false, code, error: REFUSALS[code] });

/** Base64 (no data-URL prefix, no whitespace) to bytes. The size is judged from the text BEFORE anything is allocated. */
export function decodeBase64(input: unknown, maxBytes: number): Uint8Array | "too_large" | null {
  if (typeof input !== "string" || input.length === 0) return null;
  if (input.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(input)) return null;
  const padding = input.endsWith("==") ? 2 : input.endsWith("=") ? 1 : 0;
  if ((input.length / 4) * 3 - padding > maxBytes) return "too_large";
  try {
    const raw = atob(input);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  } catch { return null; }
}

export function detectKind(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  return null;
}

function ascii(b: Uint8Array, at: number, n: number): string { let s = ""; for (let i = 0; i < n && at + i < b.length; i++) s += String.fromCharCode(b[at + i]); return s; }
const be32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const le32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const le24 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);

let crcTable: Uint32Array | null = null;
/** CRC-32 as PNG uses it (also exported so tests can build valid chunks). */
export function crc32(data: Uint8Array): number {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function join(parts: Uint8Array[]): Uint8Array {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

interface Rebuilt { bytes: Uint8Array; width: number; height: number; removed: string[] }

// ── JPEG ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Segments are copied except the ones that hold metadata: every APPn other than JFIF (APP0) and Adobe's colour flag (APP14), and comments.
function rebuildJpeg(b: Uint8Array): Rebuilt | null {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  const removed = new Set<string>();
  let width = 0, height = 0, i = 2, sawScan = false, ended = false;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    while (i < b.length && b[i] === 0xff) i++;                       // fill bytes
    if (i >= b.length) return null;
    const marker = b[i++];
    if (marker === 0xd9) { parts.push(Uint8Array.of(0xff, 0xd9)); ended = true; break; }   // EOI: the image ends here, whatever follows is dropped
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { if (marker >= 0xd0 && marker <= 0xd7 && sawScan) continue; return null; }
    if (i + 2 > b.length) return null;
    const len = (b[i] << 8) | b[i + 1];
    if (len < 2 || i + len > b.length) return null;
    const segment = b.subarray(i - 2, i + len);                      // marker bytes + length + payload
    const isApp = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xfe) removed.add("comment");
    else if (isApp && marker !== 0xe0 && marker !== 0xee) removed.add(marker === 0xe1 ? "exif_xmp" : marker === 0xe2 ? "colour_profile" : "metadata");
    else parts.push(segment);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) { if (len < 8) return null; height = (b[i + 3] << 8) | b[i + 4]; width = (b[i + 5] << 8) | b[i + 6]; }
    i += len;
    if (marker === 0xda) {                                           // entropy-coded data: copy until the next real marker
      sawScan = true;
      const start = i;
      while (i < b.length) {
        if (b[i] === 0xff && i + 1 < b.length && b[i + 1] !== 0x00 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7) && b[i + 1] !== 0xff) break;
        i++;
      }
      if (i >= b.length) return null;
      parts.push(b.subarray(start, i));
    }
  }
  if (!ended || !sawScan || width < 1 || height < 1) return null;
  return { bytes: join(parts), width, height, removed: [...removed] };
}

// ── PNG ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Kept: the critical chunks and transparency. Dropped: text, EXIF, time, resolution, colour-profile and animation chunks, and anything after IEND.
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS"]);
function rebuildPng(b: Uint8Array): Rebuilt | null {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  const removed = new Set<string>();
  let i = 8, width = 0, height = 0, first = true, sawIdat = false, ended = false;
  while (i + 12 <= b.length) {
    const len = be32(b, i);
    if (len > b.length - i - 12) return null;
    const type = ascii(b, i + 4, 4);
    const chunk = b.subarray(i, i + 12 + len);
    if (crc32(b.subarray(i + 4, i + 8 + len)) !== be32(b, i + 8 + len)) return null;
    if (first) { if (type !== "IHDR" || len !== 13) return null; width = be32(b, i + 8); height = be32(b, i + 12); first = false; }
    if (type === "acTL") return { bytes: b, width: 0, height: 0, removed: ["animated"] };
    if (PNG_KEEP.has(type)) parts.push(chunk);
    else removed.add(type === "eXIf" ? "exif" : /^[tzi]EXt$/.test(type) ? "text" : type === "iCCP" ? "colour_profile" : "metadata");
    if (type === "IDAT") sawIdat = true;
    i += 12 + len;
    if (type === "IEND") { ended = true; break; }
  }
  if (!ended || !sawIdat || width < 1 || height < 1) return null;
  return { bytes: join(parts), width, height, removed: [...removed] };
}

// ── WebP ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// A RIFF container: EXIF, XMP and colour-profile chunks are dropped and their flags cleared; animation is refused.
function rebuildWebp(b: Uint8Array): Rebuilt | null {
  const riffSize = le32(b, 4);
  if (riffSize + 8 > b.length || riffSize < 12) return null;
  const end = riffSize + 8;
  const chunks: Uint8Array[] = [];
  const removed = new Set<string>();
  let i = 12, width = 0, height = 0, sawImage = false, animated = false;
  while (i + 8 <= end) {
    const type = ascii(b, i, 4), len = le32(b, i + 4);
    const padded = len + (len & 1);
    if (i + 8 + padded > end) return null;
    const data = b.subarray(i + 8, i + 8 + len);
    let keep = true;
    if (type === "VP8X") {
      if (len < 10) return null;
      if (data[0] & 0x02) animated = true;
      width = le24(data, 4) + 1; height = le24(data, 7) + 1;
      const flags = data[0] & ~(0x20 | 0x08 | 0x04);                  // no ICC profile, EXIF or XMP any more
      const copy = new Uint8Array(len); copy.set(data); copy[0] = flags;
      chunks.push(joinChunk(type, copy));
      keep = false;
    } else if (type === "EXIF") { removed.add("exif"); keep = false; }
    else if (type === "XMP ") { removed.add("xmp"); keep = false; }
    else if (type === "ICCP") { removed.add("colour_profile"); keep = false; }
    else if (type === "ANIM" || type === "ANMF") { animated = true; keep = false; }
    else if (type === "VP8 " || type === "VP8L") {
      sawImage = true;
      if (!width) {
        if (type === "VP8 ") { if (len < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) return null; width = (data[6] | (data[7] << 8)) & 0x3fff; height = (data[8] | (data[9] << 8)) & 0x3fff; }
        else { if (len < 5 || data[0] !== 0x2f) return null; const bits = le32(data, 1); width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1; }
      }
    }
    if (keep) chunks.push(b.subarray(i, i + 8 + padded));
    i += 8 + padded;
  }
  if (animated) return { bytes: b, width: 0, height: 0, removed: ["animated"] };
  if (!sawImage || width < 1 || height < 1) return null;
  const body = join(chunks);
  const header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46]); header.set([0x57, 0x45, 0x42, 0x50], 8);
  const size = body.length + 4;
  header[4] = size & 0xff; header[5] = (size >>> 8) & 0xff; header[6] = (size >>> 16) & 0xff; header[7] = (size >>> 24) & 0xff;
  return { bytes: join([header, body]), width, height, removed: [...removed] };
}
function joinChunk(type: string, data: Uint8Array): Uint8Array {
  const pad = data.length & 1;
  const out = new Uint8Array(8 + data.length + pad);
  for (let k = 0; k < 4; k++) out[k] = type.charCodeAt(k);
  out[4] = data.length & 0xff; out[5] = (data.length >>> 8) & 0xff; out[6] = (data.length >>> 16) & 0xff; out[7] = (data.length >>> 24) & 0xff;
  out.set(data, 8);
  return out;
}

/**
 * Check a file the caller sent and return a clean copy to store. `declaredMime` is what the caller claims; it must match what the bytes are.
 * Nothing is stored from the original: only the rebuilt bytes returned here.
 */
export function checkImage(bytes: Uint8Array, declaredMime: unknown, maxBytes: number): FileCheck {
  // (not `instanceof`: bytes made in another realm, such as a test runner's, are still bytes)
  if (Object.prototype.toString.call(bytes) !== "[object Uint8Array]" || bytes.length === 0) return refuse("empty");
  if (bytes.length > maxBytes) return refuse("too_large");
  const kind = detectKind(bytes);
  if (!kind) return refuse("unsupported_type");
  if (typeof declaredMime !== "string" || declaredMime.trim().toLowerCase() !== MIME_OF[kind]) return refuse("type_mismatch");
  const rebuilt = kind === "jpeg" ? rebuildJpeg(bytes) : kind === "png" ? rebuildPng(bytes) : rebuildWebp(bytes);
  if (!rebuilt) return refuse("corrupt");
  if (rebuilt.removed.includes("animated")) return refuse("animated");
  if (rebuilt.width > MAX_SIDE || rebuilt.height > MAX_SIDE || rebuilt.width * rebuilt.height > MAX_PIXELS) return refuse("too_many_pixels");
  return { ok: true, file: { kind, mime: MIME_OF[kind], ext: EXT_OF[kind], bytes: rebuilt.bytes, width: rebuilt.width, height: rebuilt.height, originalBytes: bytes.length, removed: rebuilt.removed } };
}

/** Decode a base64 upload and check it in one step. */
export function checkBase64Image(input: unknown, declaredMime: unknown, maxBytes: number): FileCheck {
  const decoded = decodeBase64(input, maxBytes);
  if (decoded === "too_large") return refuse("too_large");
  if (!decoded) return refuse("bad_encoding");
  return checkImage(decoded, declaredMime, maxBytes);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Storage path of a client's proof: inside its own project's folder (the database insists on exactly this prefix). */
export function proofPath(ownerId: string, projectId: string, ext: string, id: string = crypto.randomUUID()): string {
  if (!UUID.test(ownerId) || !UUID.test(projectId) || !/^(jpg|png|webp)$/.test(ext) || !UUID.test(id)) throw new Error("bad proof path input");
  return `${ownerId}/${projectId}/${id}.${ext}`;
}
/** Storage path of the merchant's QRIS image: one folder per workspace, a new name per upload (versions are never overwritten). */
export function qrisPath(ownerId: string, ext: string, id: string = crypto.randomUUID()): string {
  if (!UUID.test(ownerId) || !/^(jpg|png|webp)$/.test(ext) || !UUID.test(id)) throw new Error("bad qris path input");
  return `${ownerId}/qris-${id}.${ext}`;
}
/** A path the owner may ask a link for: it must sit in their own folder. */
export function pathBelongsToOwner(path: unknown, ownerId: string): path is string {
  return typeof path === "string" && path.startsWith(`${ownerId}/`) && !path.includes("..") && !path.includes("//") && path.length <= 300;
}
