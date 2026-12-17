import { PROFESSION_LAYOUTS, type ProfessionKey } from "@/lib/passport/professionProfiles";

/**
 * Everything the owner fills in under Edit Profile (Basics, Rates, Links), arranged for the Passport's "Passport details" section.
 * Pure: it reads the profile row and returns only what is really there. A blank field is left out, never guessed.
 * (Cover is the card's cover image and the bio is "Why work with me"; neither is repeated here.)
 */
export interface PassportDetailsSource {
  username?: string | null;
  role?: string | null;
  job_title?: string | null;
  sub_roles?: readonly string[] | null;
  location?: string | null;
  passport_profession?: string | null;
  hourly_rate?: number | string | null;
  project_rate?: number | string | null;
  rate_currency?: string | null;
  website?: string | null;
  instagram_url?: string | null;
  youtube_url?: string | null;
  tiktok_url?: string | null;
  spotify_url?: string | null;
  twitter_url?: string | null;
  linkedin_url?: string | null;
  behance_url?: string | null;
  imdb_url?: string | null;
  soundcloud_url?: string | null;
  vimeo_url?: string | null;
}

export interface PassportDetailField { label: string; value: string }
export interface PassportRateFigure { label: string; figure: string; unit: string }
export interface PassportDetailLink { key: string; label: string; href: string; display: string }

export interface PassportDetails {
  identity: PassportDetailField[];
  rates: PassportRateFigure[];
  currency: string | null;
  links: PassportDetailLink[];
}

/** The same order as the Links tab of Edit Profile. */
const LINK_FIELDS: { key: keyof PassportDetailsSource; label: string }[] = [
  { key: "website", label: "Website" },
  { key: "instagram_url", label: "Instagram" },
  { key: "youtube_url", label: "YouTube" },
  { key: "tiktok_url", label: "TikTok" },
  { key: "spotify_url", label: "Spotify" },
  { key: "twitter_url", label: "X" },
  { key: "linkedin_url", label: "LinkedIn" },
  { key: "behance_url", label: "Behance" },
  { key: "imdb_url", label: "IMDb" },
  { key: "soundcloud_url", label: "SoundCloud" },
  { key: "vimeo_url", label: "Vimeo" },
];

const clean = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const titleCase = (value: string): string =>
  value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** A web address a Passport may link to: http(s) only. Anything else (javascript:, data:, a bare word) is not a link. */
export function safePassportLink(raw: unknown): { href: string; display: string } | null {
  const value = clean(raw);
  if (!value || /\s/.test(value)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.hostname.includes(".")) return null;
  const display = `${url.hostname.replace(/^www\./i, "")}${url.pathname.replace(/\/+$/, "")}`;
  return { href: url.toString(), display };
}

/** A rate as a figure: "$75", "€2,000". A blank, zero or unreadable amount is no rate. */
export function formatRateFigure(amount: unknown, currency?: string | null): string | null {
  const value = typeof amount === "string" ? Number.parseFloat(amount) : typeof amount === "number" ? amount : NaN;
  if (!Number.isFinite(value) || value <= 0) return null;
  const code = clean(currency).toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${code} ${Math.round(value).toLocaleString("en-US")}`;
  }
}

export function buildPassportDetails(source: PassportDetailsSource): PassportDetails {
  const identity: PassportDetailField[] = [];
  const username = clean(source.username).replace(/^@/, "");
  if (username) identity.push({ label: "Handle", value: `@${username}` });
  const mainRole = clean(source.job_title) || clean(source.role);
  if (mainRole) identity.push({ label: "Main role", value: mainRole });
  const others = [...new Set((source.sub_roles ?? []).map(clean).filter(Boolean).map(titleCase))]
    .filter((role) => role.toLowerCase() !== mainRole.toLowerCase());
  if (others.length > 0) identity.push({ label: "Also", value: others.join(" · ") });
  const location = clean(source.location);
  if (location) identity.push({ label: "Based in", value: location });
  const layout = PROFESSION_LAYOUTS[clean(source.passport_profession) as ProfessionKey];
  if (layout) identity.push({ label: "Passport type", value: layout.label });

  const rates: PassportRateFigure[] = [];
  const hourly = formatRateFigure(source.hourly_rate, source.rate_currency);
  if (hourly) rates.push({ label: "Hourly rate", figure: hourly, unit: "per hour" });
  const project = formatRateFigure(source.project_rate, source.rate_currency);
  if (project) rates.push({ label: "Project rate", figure: project, unit: "per project" });

  const links: PassportDetailLink[] = [];
  for (const field of LINK_FIELDS) {
    const link = safePassportLink(source[field.key]);
    if (link) links.push({ key: String(field.key), label: field.label, ...link });
  }

  return { identity, rates, currency: rates.length > 0 ? clean(source.rate_currency).toUpperCase() || "USD" : null, links };
}

export const passportDetailsIsEmpty = (details: PassportDetails): boolean =>
  details.identity.length === 0 && details.rates.length === 0 && details.links.length === 0;
