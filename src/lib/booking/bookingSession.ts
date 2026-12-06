// What a guest's browser remembers about booking with one professional: a verified session (so they are not asked for a code again for a
// day) and the idempotency key of an attempt in flight (so a retry after a dropped connection is the same booking, never a second one).
// Everything is per professional, wrapped in try/catch (private windows and blocked storage must not break booking), and holds no personal
// data beyond a masked address used to say "Verified as a***@example.com".

const TOKEN_PREFIX = "kretopia.booking.session.";
const ATTEMPT_PREFIX = "kretopia.booking.attempt.";

function slotKey(prefix: string, handle: string): string { return `${prefix}${handle.replace(/^@/, "").toLowerCase()}`; }
function read<T>(store: () => Storage, key: string): T | null { try { const raw = store().getItem(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; } }
function write(store: () => Storage, key: string, value: unknown): void { try { store().setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } }
function remove(store: () => Storage, key: string): void { try { store().removeItem(key); } catch { /* storage blocked */ } }
const local = () => window.localStorage;
const session = () => window.sessionStorage;

interface StoredSession { token: string; expiresAt: string; hint: string | null }

/** The live session token for this professional, or null once it has expired (an expired one is forgotten). */
export function readGuestToken(handle: string, now: Date = new Date()): string | null {
  const key = slotKey(TOKEN_PREFIX, handle);
  const stored = read<StoredSession>(local, key);
  if (!stored || typeof stored.token !== "string" || !/^bkg_[A-Za-z0-9_-]{4,}$/.test(stored.token)) return null;
  const expires = Date.parse(stored.expiresAt);
  if (!Number.isFinite(expires) || expires - 60_000 <= now.getTime()) { remove(local, key); return null; }
  return stored.token;
}

export function storeGuestToken(handle: string, token: string, expiresAt: string, hint?: string): void {
  write(local, slotKey(TOKEN_PREFIX, handle), { token, expiresAt, hint: hint ?? null } satisfies StoredSession);
}

export function readGuestHint(handle: string): string | null {
  const stored = read<StoredSession>(local, slotKey(TOKEN_PREFIX, handle));
  return stored && typeof stored.hint === "string" ? stored.hint : null;
}

/** `ana@example.com` -> `a**@example.com`: enough to recognise, not enough to harvest. */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.trim().toLowerCase().split("@");
  if (!domain) return "";
  return `${name.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(name.length - 1, 6)))}@${domain}`;
}

export function clearGuestToken(handle: string): void { remove(local, slotKey(TOKEN_PREFIX, handle)); }

function randomKey(): string {
  const bytes = new Uint8Array(15);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);
}

/** The idempotency key of "this booking attempt": the same until it succeeds (or is forgotten), so a retry cannot book twice. */
export function attemptKey(handle: string, what: string): string {
  const key = `${slotKey(ATTEMPT_PREFIX, handle)}.${what}`;
  const existing = read<string>(session, key);
  if (typeof existing === "string" && /^[A-Za-z0-9_-]{8,120}$/.test(existing)) return existing;
  const fresh = `bk-${randomKey()}`;
  write(session, key, fresh);
  return fresh;
}

export function forgetAttempt(handle: string, what: string): void { remove(session, `${slotKey(ATTEMPT_PREFIX, handle)}.${what}`); }
