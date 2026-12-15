// The link a person types into onboarding, made usable before it is sent: "janedoe.com" is a web address, a sentence is not.
// Mirrors normalizeUserUrl in supabase/functions/_shared/pageImport.ts (a test keeps the two in step); the server
// still decides what may be fetched.

export function normalizeImportUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value || /\s/.test(value) || value.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/]*\.[^/]*:\d/.test(value)) return null; // mailto:, javascript:, …
    value = `https://${value.replace(/^\/\//, "")}`;
  }
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Runs a request with its own deadline, so one slow call cannot discard another that finished. */
export function withDeadline<T>(p: PromiseLike<T>, ms: number, label = "request"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** What `import-profile-url` returns on success (the legacy flat fields plus where each value came from). */
export interface LinkImportResult {
  success?: boolean;
  outcome?: "ok" | "partial";
  login_wall?: boolean;
  source_url?: string;
  full_name?: string | null;
  role?: string | null;
  bio?: string | null;
  location?: string | null;
  skills?: string[];
  credits?: { project_name: string; role?: string; project_type?: string; year?: number | null }[];
  fields?: Record<string, { value: unknown; strategy: string; confidence: "high" | "medium" | "low" }>;
  error?: string;
}
