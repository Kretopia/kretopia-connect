// Where an export may be written. A file of real people's data must never land inside the repository, even in a git-ignored folder: one wrong `git add -f`
// and it is public. Pure path logic (no filesystem access), so it is tested.
import { isAbsolute, relative, resolve, sep } from "node:path";

export type OutputCheck = { ok: true; path: string } | { ok: false; reason: string };

export function checkOutputPath(out: string | undefined, repoRoot: string): OutputCheck {
  if (!out || out.trim() === "") return { ok: false, reason: "Give --out <file.csv>: a path OUTSIDE the repository." };
  const path = resolve(out);
  if (!path.toLowerCase().endsWith(".csv")) return { ok: false, reason: "The output file must end in .csv." };
  const rel = relative(resolve(repoRoot), path);
  const inside = rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
  if (inside) return { ok: false, reason: "Refusing to write inside the repository. Choose a folder outside it, for example one under your home directory." };
  if (path.split(sep).includes("node_modules")) return { ok: false, reason: "Refusing to write inside node_modules." };
  return { ok: true, path };
}
