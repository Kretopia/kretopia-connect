// A client's proof of payment, prepared in the browser before it is sent. This is a courtesy check (a clear message, no wasted upload): the
// server looks at the file's bytes again and is the only judge.
export const MAX_PROOF_BYTES = 4 * 1024 * 1024;
export const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function checkProofFile(file: { type: string; size: number }): string | null {
  if (!(PROOF_TYPES as readonly string[]).includes(file.type)) return "Attach a JPEG, PNG or WebP screenshot.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_PROOF_BYTES) return "That file is over 4 MB. Attach a smaller screenshot.";
  return null;
}

/** The file as plain base64 text (no `data:` prefix), the way the endpoint takes it. */
export function readProof(file: Blob): Promise<{ mime: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("We couldn't read that file."));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      if (comma < 0) { reject(new Error("We couldn't read that file.")); return; }
      resolve({ mime: file.type, data: result.slice(comma + 1) });
    };
    reader.readAsDataURL(file);
  });
}

/** `datetime-local` text (the guest's own clock) as a UTC instant; null when it is empty, invalid or in the future. */
export function paidAtToIso(local: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const d = new Date(local);
  if (!Number.isFinite(d.getTime()) || d.getTime() > now.getTime() + 5 * 60_000) return null;
  return d.toISOString();
}
