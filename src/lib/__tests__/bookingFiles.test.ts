import { describe, expect, it } from "vitest";
import {
  MAX_PROOF_BYTES, checkBase64Image, checkImage, crc32, decodeBase64, detectKind, pathBelongsToOwner, proofPath, qrisPath,
} from "../../../supabase/functions/_shared/bookingFiles";

const enc = (s: string) => new TextEncoder().encode(s);
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const text = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return s; };
const b64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

// ── builders for tiny, structurally valid files ────────────────────────────────────────────────────────────────────────
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const body = cat(enc(type), data);
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, data.length);
  const crc = new Uint8Array(4); new DataView(crc.buffer).setUint32(0, crc32(body));
  return cat(len, body, crc);
}
function png({ w = 2, h = 2, extra = [] as Uint8Array[], trailing = new Uint8Array(0) } = {}): Uint8Array {
  const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer); dv.setUint32(0, w); dv.setUint32(4, h); ihdr.set([8, 2, 0, 0, 0], 8);
  return cat(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), pngChunk("IHDR", ihdr), ...extra, pngChunk("IDAT", Uint8Array.of(0x78, 0x9c, 1, 2, 3)), pngChunk("IEND", new Uint8Array(0)), trailing);
}
function seg(marker: number, payload: Uint8Array): Uint8Array { const len = payload.length + 2; return cat(Uint8Array.of(0xff, marker, len >> 8, len & 0xff), payload); }
function jpeg({ w = 3, h = 2, extra = [] as Uint8Array[], trailing = new Uint8Array(0), end = true } = {}): Uint8Array {
  const sof = seg(0xc0, Uint8Array.of(8, h >> 8, h & 0xff, w >> 8, w & 0xff, 1, 1, 0x11, 0));
  const sos = seg(0xda, Uint8Array.of(1, 1, 0, 0, 63, 0));
  return cat(Uint8Array.of(0xff, 0xd8), seg(0xe0, enc("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")), ...extra, sof, sos, Uint8Array.of(0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56), end ? Uint8Array.of(0xff, 0xd9) : new Uint8Array(0), trailing);
}
const le32 = (n: number) => Uint8Array.of(n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff);
function riff(chunks: Uint8Array[]): Uint8Array { const body = cat(enc("WEBP"), ...chunks); return cat(enc("RIFF"), le32(body.length), body); }
function wchunk(type: string, data: Uint8Array): Uint8Array { return cat(enc(type), le32(data.length), data, data.length & 1 ? Uint8Array.of(0) : new Uint8Array(0)); }
function webp({ extra = [] as Uint8Array[], flags = 0, w = 4, h = 5 } = {}): Uint8Array {
  const vp8x = new Uint8Array(10); vp8x[0] = flags; vp8x[4] = (w - 1) & 0xff; vp8x[7] = (h - 1) & 0xff;
  const vp8l = Uint8Array.of(0x2f, 0, 0, 0, 0);
  return riff([wchunk("VP8X", vp8x), wchunk("VP8L", vp8l), ...extra]);
}

describe("detecting what a file really is", () => {
  it("knows the three image formats by their bytes, and nothing else", () => {
    expect(detectKind(jpeg())).toBe("jpeg");
    expect(detectKind(png())).toBe("png");
    expect(detectKind(webp())).toBe("webp");
    for (const bad of ["<svg xmlns='http://www.w3.org/2000/svg'></svg>", "<html><script>alert(1)</script>", "%PDF-1.7", "GIF89a....", "PK\u0003\u0004zip", "#!/bin/sh\nrm -rf /"]) expect(detectKind(enc(bad))).toBeNull();
  });
});

describe("checkImage refuses what is not a clean still image", () => {
  const ok = (r: ReturnType<typeof checkImage>) => (r.ok === true ? r.file : (() => { throw new Error("code" in r ? r.code : "refused"); })());
  it("refuses empty, oversize and unsupported files with a stable code", () => {
    expect(checkImage(new Uint8Array(0), "image/png", 1000)).toMatchObject({ ok: false, code: "empty" });
    expect(checkImage(png(), "image/png", 10)).toMatchObject({ ok: false, code: "too_large" });
    expect(checkImage(enc("<svg></svg>"), "image/svg+xml", 1000)).toMatchObject({ ok: false, code: "unsupported_type" });
    expect(checkImage(enc("%PDF-1.4 ..."), "application/pdf", 1000)).toMatchObject({ ok: false, code: "unsupported_type" });
  });
  it("refuses a file whose bytes disagree with the type it declares", () => {
    expect(checkImage(png(), "image/jpeg", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "type_mismatch" });
    expect(checkImage(jpeg(), "image/png", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "type_mismatch" });
    expect(checkImage(jpeg(), undefined, MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "type_mismatch" });
    expect(checkImage(jpeg(), "text/html", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "type_mismatch" });
  });
  it("refuses damaged or truncated files", () => {
    expect(checkImage(jpeg({ end: false }), "image/jpeg", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "corrupt" });
    const bad = png(); bad[bad.length - 20] ^= 0xff;                                  // inside a chunk: its CRC no longer matches
    expect(checkImage(bad, "image/png", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "corrupt" });
    expect(checkImage(png().subarray(0, 40), "image/png", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "corrupt" });
    expect(checkImage(cat(enc("RIFF"), le32(1000), enc("WEBP")), "image/webp", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "corrupt" });
  });
  it("refuses a picture big enough to be a decompression bomb, and animations", () => {
    expect(checkImage(png({ w: 30000, h: 30000 }), "image/png", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "too_many_pixels" });
    expect(checkImage(jpeg({ w: 9000, h: 9000 }), "image/jpeg", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "too_many_pixels" });
    expect(checkImage(webp({ flags: 0x02 }), "image/webp", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "animated" });
    const apng = png({ extra: [pngChunk("acTL", new Uint8Array(8))] });
    expect(checkImage(apng, "image/png", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "animated" });
  });

  it("JPEG: removes camera, location and comment segments and everything after the image ends", () => {
    const gps = seg(0xe1, enc("Exif\0\0GPSLatitudeRef-8.65 GPSLongitude 115.21"));
    const xmp = seg(0xe1, enc("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>author</x:xmpmeta>"));
    const com = seg(0xfe, enc("secret comment"));
    const icc = seg(0xe2, enc("ICC_PROFILE\0"));
    const input = jpeg({ extra: [gps, xmp, com, icc], trailing: enc("<script>alert(1)</script>PAYLOAD") });
    const f = ok(checkImage(input, "image/jpeg", MAX_PROOF_BYTES));
    const out = text(f.bytes);
    for (const secret of ["Exif", "GPSLat", "xmpmeta", "secret comment", "ICC_PROFILE", "<script>", "PAYLOAD"]) expect(out).not.toContain(secret);
    expect(out).toContain("JFIF");
    expect(f.bytes[0]).toBe(0xff); expect(f.bytes[1]).toBe(0xd8);
    expect(f.bytes[f.bytes.length - 2]).toBe(0xff); expect(f.bytes[f.bytes.length - 1]).toBe(0xd9);
    expect(f).toMatchObject({ kind: "jpeg", mime: "image/jpeg", ext: "jpg", width: 3, height: 2 });
    expect(f.removed).toEqual(expect.arrayContaining(["exif_xmp", "comment", "colour_profile"]));
    expect(f.bytes.length).toBeLessThan(input.length);
  });
  it("JPEG: the picture data is kept byte for byte (stuffed bytes and restart markers included)", () => {
    const f = ok(checkImage(jpeg(), "image/jpeg", MAX_PROOF_BYTES));
    expect([...f.bytes.subarray(f.bytes.length - 9)]).toEqual([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9].slice(0, 9));
  });

  it("PNG: removes text, EXIF, time and colour-profile chunks and trailing bytes; keeps transparency", () => {
    const input = png({ extra: [pngChunk("tEXt", enc("Author\0Dewi Example")), pngChunk("eXIf", enc("GPS")), pngChunk("tIME", new Uint8Array(7)), pngChunk("iCCP", enc("profile")), pngChunk("tRNS", Uint8Array.of(0, 0))], trailing: enc("TRAILING-PAYLOAD") });
    const f = ok(checkImage(input, "image/png", MAX_PROOF_BYTES));
    const out = text(f.bytes);
    for (const secret of ["Dewi", "Author", "eXIf", "tIME", "iCCP", "TRAILING-PAYLOAD"]) expect(out).not.toContain(secret);
    expect(out).toContain("tRNS"); expect(out).toContain("IDAT"); expect(out.endsWith("IEND\xae\x42\x60\x82")).toBe(true);
    expect(f).toMatchObject({ kind: "png", ext: "png", width: 2, height: 2 });
    expect(f.removed).toEqual(expect.arrayContaining(["text", "exif", "colour_profile", "metadata"]));
  });
  it("PNG: a clean file comes back unchanged", () => {
    const clean = png();
    const f = ok(checkImage(clean, "image/png", MAX_PROOF_BYTES));
    expect([...f.bytes]).toEqual([...clean]); expect(f.removed).toEqual([]);
  });

  it("WebP: removes EXIF, XMP and colour-profile chunks and clears their flags; the RIFF size stays right", () => {
    const input = webp({ flags: 0x20 | 0x08 | 0x04 | 0x10, extra: [wchunk("EXIF", enc("GPS-DATA!")), wchunk("XMP ", enc("<xmp>secret</xmp>")), wchunk("ICCP", enc("icc"))] });
    const f = ok(checkImage(input, "image/webp", MAX_PROOF_BYTES));
    const out = text(f.bytes);
    for (const secret of ["GPS-DATA", "secret", "EXIF", "XMP ", "ICCP"]) expect(out).not.toContain(secret);
    const flags = f.bytes[20];
    expect(flags & (0x20 | 0x08 | 0x04)).toBe(0); expect(flags & 0x10).toBe(0x10);   // alpha stays
    const size = f.bytes[4] | (f.bytes[5] << 8) | (f.bytes[6] << 16) | (f.bytes[7] << 24);
    expect(size + 8).toBe(f.bytes.length);
    expect(f).toMatchObject({ kind: "webp", ext: "webp", width: 4, height: 5 });
    expect(f.removed).toEqual(expect.arrayContaining(["exif", "xmp", "colour_profile"]));
  });
});

describe("base64 uploads", () => {
  it("decodes good input and refuses anything that is not plain base64", () => {
    const p = png();
    expect([...(decodeBase64(b64(p), 1000) as Uint8Array)]).toEqual([...p]);
    expect(decodeBase64("data:image/png;base64," + b64(p), 100000)).toBeNull();
    expect(decodeBase64("not base64!", 100)).toBeNull();
    expect(decodeBase64("", 100)).toBeNull();
    expect(decodeBase64(42, 100)).toBeNull();
    expect(decodeBase64("abc", 100)).toBeNull();                       // length is not a multiple of 4
  });
  it("judges the size from the text, before decoding", () => {
    expect(decodeBase64("A".repeat(4000), 1000)).toBe("too_large");
  });
  it("checkBase64Image goes from text to a clean file in one step", () => {
    const r = checkBase64Image(b64(jpeg({ extra: [seg(0xe1, enc("Exif\0\0secret"))] })), "image/jpeg", MAX_PROOF_BYTES);
    expect(r.ok).toBe(true);
    expect(checkBase64Image("%%%", "image/jpeg", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "bad_encoding" });
    expect(checkBase64Image("A".repeat(8_000_000), "image/jpeg", MAX_PROOF_BYTES)).toMatchObject({ ok: false, code: "too_large" });
  });
});

describe("storage paths", () => {
  const owner = "00000000-0000-4000-8000-00000000000a", project = "11111111-1111-4111-8111-111111111111", id = "22222222-2222-4222-8222-222222222222";
  it("a proof sits in its project's own folder, the shape the database insists on", () => {
    expect(proofPath(owner, project, "jpg", id)).toBe(`${owner}/${project}/${id}.jpg`);
    expect(() => proofPath(owner, "../x", "jpg", id)).toThrow();
    expect(() => proofPath(owner, project, "svg", id)).toThrow();
  });
  it("a QRIS image gets a new name every time and never overwrites an older version", () => {
    expect(qrisPath(owner, "png", id)).toBe(`${owner}/qris-${id}.png`);
    expect(qrisPath(owner, "png")).not.toBe(qrisPath(owner, "png"));
  });
  it("an owner may only ask for a link to a file in their own folder", () => {
    expect(pathBelongsToOwner(`${owner}/x/y.jpg`, owner)).toBe(true);
    expect(pathBelongsToOwner(`${owner}x/y.jpg`, owner)).toBe(false);
    expect(pathBelongsToOwner(`other/${owner}/y.jpg`, owner)).toBe(false);
    expect(pathBelongsToOwner(`${owner}/../other/y.jpg`, owner)).toBe(false);
    expect(pathBelongsToOwner(null, owner)).toBe(false);
  });
});
