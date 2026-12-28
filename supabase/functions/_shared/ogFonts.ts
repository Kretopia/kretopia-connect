// Fonts and text fitting for the link-preview images (epk-, event- and project-og-image).
// The wasm renderer has no system fonts: without buffers it draws every shape and silently skips all text.

const FONTSHARE = "https://cdn.fontshare.com/wf";

// Satoshi, the site's typeface (medium, bold, black): the files index.html's stylesheet resolves to.
const SATOSHI = [
  `${FONTSHARE}/P2LQKHE6KA6ZP4AAGN72KDWMHH6ZH3TA/ZC32TK2P7FPS5GFTL46EU6KQJA24ZYDB/7AHDUZ4A7LFLVFUIFSARGIWCRQJHISQP.ttf`,
  `${FONTSHARE}/LAFFD4SDUCDVQEXFPDC7C53EQ4ZELWQI/PXCT3G6LO6ICM5I3NTYENYPWJAECAWDD/GHM6WVH6MILNYOOCXHXB5GTSGNTMGXZR.ttf`,
  `${FONTSHARE}/NHPGVFYUXYXE33DZ75OIT4JFGHITX5PE/PSUTMASCDJTVPERDYJZPN23BVUFUCQIF/J64QX5IPOHK56I2KYUNBQ5M2XWZEYKYX.ttf`,
];
// Inter, complete: for letters Satoshi lacks (Greek, Cyrillic, Vietnamese...) and in its place when its host does not answer.
const INTER_BOLD = "https://cdn.jsdelivr.net/gh/rsms/inter@v3.19/docs/font-files/Inter-Bold.otf";
const INTER = ["https://cdn.jsdelivr.net/gh/rsms/inter@v3.19/docs/font-files/Inter-Medium.otf", INTER_BOLD];

const NOT_IN_SATOSHI = /[\u00AA\u00BA\u0124\u0125\u012C\u012D\u0132\u0133\u0138\u014E\u014F\u016C\u016D\u017F\u01A0\u01A1\u01AF\u01B0\u0370-\u045F\u1EA0-\u1EF9]/;

// One download per file for the life of the instance; a failed one is tried again next time.
const files = new Map<string, Promise<Uint8Array>>();
function load(url: string): Promise<Uint8Array> {
  let file = files.get(url);
  if (!file) {
    file = (async () => {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 5000);
      try {
        const res = await fetch(url, { signal: abort.signal });
        if (!res.ok) throw new Error(`Font unavailable (${res.status})`);
        return new Uint8Array(await res.arrayBuffer());
      } finally {
        clearTimeout(timer);
      }
    })();
    file.catch(() => files.delete(url));
    files.set(url, file);
  }
  return file;
}

/**
 * The font-family of a line: Inter when Satoshi lacks one of its letters. Set it on the whole <text>, never on a word:
 * the renderer prints boxes, or drops the line, when one line needs two fonts.
 */
export function face(line: string): string {
  return NOT_IN_SATOSHI.test(line) ? "Inter" : "sans-serif";
}

/** The renderer's `font` option for this image. Throws when a font it needs does not load: no preview is better than a blank one. */
export async function ogFont(svg: string) {
  let family = "Satoshi";
  let base: Uint8Array[];
  try {
    base = await Promise.all(SATOSHI.map(load));
  } catch {
    family = "Inter";
    base = await Promise.all(INTER.map(load));
  }
  if (svg.includes('font-family="Inter"')) base.push(await load(INTER_BOLD));
  return {
    fontBuffers: base,
    defaultFontFamily: family,
    sansSerifFamily: family,
  };
}

/** Drops what the fonts above cannot print, emoji included (it would show as empty boxes), and control characters (invalid in SVG). */
export function drawable(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(
      /[^ -~\u00A1-\u00AC\u00AE-\u0148\u014A-\u017F\u01A0\u01A1\u01AF\u01B0\u0218-\u021B\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03CE\u0400-\u045F\u1EA0-\u1EF9\u2013\u2014\u2018-\u201A\u201C-\u201E\u2022\u2026\u20AC\u2122]/g,
      "",
    )
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Largest font size up to `max` that keeps the text within `width`. 0.62em is a wide average for bold letters, capitals more. */
export function fitSize(text: string, max: number, width: number): number {
  let em = 0;
  for (const char of text) em += /[A-ZÀ-ÞŁŠŽ\u0410-\u042F\u0391-\u03A9@%&mwMW]/.test(char) ? 0.8 : 0.6;
  return Math.min(max, Math.floor(width / Math.max(em, 1)));
}
