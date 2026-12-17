// Scout's matching engine: is this opportunity right for this person, and why.
//
// One pure module (no network, no AI, no Deno or browser globals) used in two places:
//   - the scan (scout-gigs), to decide what is saved to someone's list and in what order;
//   - the For You list in the app, which scores the saved gigs again against the Passport as it is today,
//     so an edit to the Passport is reflected at once and an old row cannot outlive the profile it was matched to.
//
// Why it exists. The previous scorer split every Passport phrase into single words and matched those against job
// titles. "Product Development" became "product" and "development", so a software engineer was shown "Product
// Designer"; "Software Engineering" contains "engineer", which placed that person in the music family ("sound
// engineer"); and interests were merged with professional skills. A thin profile was matched on any creative title.
//
// What it does instead:
//   1. Reads the Passport into fields of work the person really holds (their role, sub-roles, credits and
//      professional skills). Interests are kept apart and never make a field "held".
//   2. Reads the listing: its field of work from the title, the skills it names, which of those it requires,
//      and the years of experience it asks for.
//   3. Scores role fit, skill coverage, missing requirements, experience, place, freshness and stated preferences,
//      each as its own number, and returns them with the evidence: matched skills, requirements met, requirements
//      missing, and what could not be checked.
//   4. Excludes what is clearly not for the person. Nothing is ever assumed: a skill the Passport does not list is
//      missing, and a Passport with no skills is "not checked", never "qualified".

export type FieldId =
  | "audio-music" | "video-motion" | "photo" | "games-3d" | "illustration-art" | "creative-direction" | "product-ux"
  | "design-brand" | "writing-content" | "social-community" | "modeling-talent" | "performance" | "beauty-body"
  | "fashion-craft" | "events-production" | "marketing" | "data-ai" | "engineering" | "product-program"
  | "sales-accounts" | "ops-finance-people";

interface FieldDef {
  id: FieldId;
  label: string;
  /** Names the job outright ("software engineer"). */
  strong: RegExp;
  /** Only hints at it ("engineering"). Half the weight of `strong`. */
  weak?: RegExp;
  /** Skills that are evidence of this field, in canonical form. */
  skills: string[];
  /** Fields close enough that someone in one is a plausible, weaker, candidate for the other: never enough on its own. */
  adjacent: FieldId[];
}

// Order matters only for ties: the more specific crafts come first ("sound engineer" is audio, not engineering).
export const FIELDS: FieldDef[] = [
  { id: "audio-music", label: "Audio & music",
    strong: /\b(sound (engineer|designer|editor|mixer|recordist)|audio (engineer|producer|editor|designer)|(mixing|mastering|recording) engineer|music (producer|supervisor|director|editor|composer|teacher)|composer|songwriter|beat ?maker|dj|musician|vocalist|singer|session (player|musician)|foley|boom operator|guitarist|drummer|bassist|pianist)\b/,
    weak: /\b(music|audio|sound|podcast\w*)\b/,
    skills: ["ableton live", "logic pro", "pro tools", "fl studio", "mixing", "mastering", "sound design", "music production", "songwriting", "composition", "audio editing", "recording", "djing", "foley", "podcast production", "live sound"],
    adjacent: ["performance", "events-production"] },
  { id: "video-motion", label: "Video & motion",
    strong: /\b(video (editor|producer|grapher|journalist)|videograph\w*|motion (designer|graphics?|artist)|animator|animation|cinematograph\w*|director of photography|dop|film ?maker|film (editor|director)|colou?rist|vfx|compositor|camera operator|drone (pilot|operator))\b/,
    weak: /\b(video|film|motion|post[- ]production)\b/,
    skills: ["video editing", "after effects", "premiere pro", "final cut pro", "davinci resolve", "motion graphics", "animation", "cinema 4d", "color grading", "cinematography", "vfx", "compositing", "storyboarding", "videography", "nuke"],
    adjacent: ["photo", "games-3d", "events-production", "design-brand"] },
  { id: "photo", label: "Photography",
    strong: /\b(photograph\w*|photo (editor|retoucher|journalist)|retoucher|second shooter)\b/,
    weak: /\bphoto\b/,
    skills: ["photography", "lightroom", "photo editing", "retouching", "capture one", "studio lighting", "portrait photography", "product photography"],
    adjacent: ["video-motion"] },
  { id: "games-3d", label: "Games & 3D",
    strong: /\b(3d (artist|modell?er|animator|generalist|designer)|game (designer|artist|developer|programmer)|level designer|technical artist|unity developer|unreal (developer|engineer|artist)|character artist|environment artist)\b/,
    weak: /\b(3d|game|gaming)\b/,
    skills: ["blender", "maya", "3ds max", "unity", "unreal engine", "zbrush", "3d modeling", "rigging", "texturing", "substance painter", "game design", "houdini"],
    adjacent: ["illustration-art", "video-motion", "engineering"] },
  { id: "illustration-art", label: "Illustration & art",
    strong: /\b(illustrat\w*|concept artist|storyboard\w*|comic artist|painter|muralist|sculpt\w*|ceramic\w*|print ?maker|fine artist|curator|art handler)\b/,
    weak: /\b(artist|artwork)\b/,
    skills: ["illustration", "procreate", "drawing", "painting", "concept art", "character design", "storyboarding", "digital painting", "printmaking", "ceramics", "sculpture"],
    adjacent: ["design-brand", "games-3d"] },
  { id: "creative-direction", label: "Creative direction",
    strong: /\b(creative director|art director|design director|head of (creative|design|brand)|chief creative|brand director|creative lead|creative strategist)\b/,
    skills: ["art direction", "creative direction", "brand strategy", "creative strategy", "campaign concepting"],
    adjacent: ["design-brand", "product-ux", "video-motion", "marketing"] },
  { id: "product-ux", label: "Product & UX design",
    strong: /\b(ux|ui|user experience|user interface|product designer|interaction designer|(ux|user) research\w*|service designer|design systems?|experience designer|content designer)\b/,
    skills: ["ux design", "ui design", "figma", "sketch", "prototyping", "wireframing", "user research", "usability testing", "design systems", "interaction design", "information architecture", "adobe xd"],
    adjacent: ["design-brand", "creative-direction"] },
  { id: "design-brand", label: "Design & brand",
    strong: /\b((graphic|brand|visual|packaging|communication|presentation|logo|marketing|digital|web) design\w*|typograph\w*|layout artist)\b/,
    weak: /\b(designer|design|branding)\b/,
    skills: ["graphic design", "photoshop", "illustrator", "indesign", "branding", "brand identity", "typography", "logo design", "packaging design", "layout", "canva", "print design", "visual design"],
    adjacent: ["product-ux", "illustration-art", "creative-direction"] },
  { id: "writing-content", label: "Writing & content",
    strong: /\b(copywrit\w*|content writer|technical writer|writer|journalist|editor|proofreader|screenwriter|script ?writer|content strategist|ghostwriter|translator)\b/,
    weak: /\b(editorial|writing)\b/,
    skills: ["copywriting", "content writing", "editing", "proofreading", "technical writing", "screenwriting", "storytelling", "journalism", "translation", "content strategy", "blogging"],
    adjacent: ["marketing", "social-community"] },
  { id: "social-community", label: "Social & community",
    strong: /\b(social media|community (manager|lead)|content creator|ugc|influencer|creator partnerships?|streamer|tiktok)\b/,
    weak: /\b(community|creator)\b/,
    skills: ["social media", "community management", "content creation", "tiktok", "instagram", "youtube", "influencer marketing", "ugc", "live streaming"],
    adjacent: ["marketing", "writing-content"] },
  { id: "modeling-talent", label: "Modeling & talent",
    strong: /\b((fashion|fit|commercial|hand|runway) models?|models? (wanted|needed)|runway|brand ambassador|casting call)\b/,
    weak: /\b(model(s|ing|ling)?|lookbook)\b/,
    skills: ["modeling", "runway", "posing", "commercial modeling", "fit modeling"],
    adjacent: ["performance", "fashion-craft"] },
  { id: "performance", label: "Acting, dance & performance",
    strong: /\b(actor|actress|acting|dancer|choreograph\w*|performer|voice ?over( artist)?|voice actor|comedian|presenter|emcee|stunt\w*)\b/,
    skills: ["acting", "dance", "choreography", "voice over", "improv", "stage combat", "presenting", "singing"],
    adjacent: ["modeling-talent", "audio-music"] },
  { id: "beauty-body", label: "Beauty, tattoo & body art",
    strong: /\b(tattoo\w*|piercer|barber|hair ?stylist|hairdresser|make-?up artist|mua|nail (tech\w*|artist)|esthetician|lash (tech\w*|artist))\b/,
    skills: ["tattooing", "makeup", "hair styling", "barbering", "nail art", "special effects makeup", "piercing"],
    adjacent: ["fashion-craft"] },
  { id: "fashion-craft", label: "Fashion & craft",
    strong: /\b(fashion (designer|stylist|buyer)|stylist|costume\w*|wardrobe|tailor|seamstress|pattern ?maker|jewell?er\w*|textile\w*|milliner)\b/,
    weak: /\bfashion\b/,
    skills: ["fashion design", "styling", "pattern making", "sewing", "costume design", "textile design", "jewelry design", "garment construction"],
    adjacent: ["beauty-body", "modeling-talent"] },
  { id: "events-production", label: "Events, stage & set",
    strong: /\b(event (manager|producer|coordinator|planner)|stage ?manager|stagehand|lighting (designer|technician)|gaffer|grip|production (assistant|coordinator|manager|designer)|set (designer|dresser)|line producer|scenograph\w*|festival)\b/,
    weak: /\b(events?|production)\b/,
    skills: ["event production", "event planning", "stage management", "lighting design", "set design", "production management", "live events"],
    adjacent: ["video-motion", "audio-music"] },
  { id: "marketing", label: "Marketing & growth",
    strong: /\b(marketing|marketer|growth|seo|sem|ppc|paid (media|social|search)|brand manager|demand gen\w*|crm manager|public relations|communications manager)\b/,
    skills: ["marketing", "digital marketing", "seo", "google ads", "meta ads", "email marketing", "content marketing", "growth marketing", "marketing strategy", "google analytics", "paid social", "public relations", "hubspot"],
    adjacent: ["social-community", "writing-content", "sales-accounts"] },
  { id: "data-ai", label: "Data & AI",
    strong: /\b(data (scientist|analyst|engineer|architect)|machine learning|ml engineer|ai engineer|deep learning|nlp|analytics engineer|business intelligence|bi (developer|analyst)|research scientist|prompt engineer|mlops)\b/,
    weak: /\b(data|analytics)\b/,
    skills: ["machine learning", "data analysis", "data science", "sql", "pandas", "pytorch", "tensorflow", "deep learning", "nlp", "statistics", "tableau", "power bi", "data engineering", "llm", "artificial intelligence", "prompt engineering", "r"],
    adjacent: ["engineering"] },
  { id: "engineering", label: "Engineering",
    strong: /\b(software (engineer\w*|develop\w*|architect\w*)|(front|back)[- ]?end|full[- ]?stack|(web|mobile|app|ios|android|react|node|python|java|php|ruby|blockchain) (developer|engineer)|devops|site reliability|sre|(platform|cloud|infrastructure|security|qa|test|systems?|solutions?|staff|principal) (engineer|architect)|sdet|embedded|firmware|engineering (manager|lead|director)|head of engineering|vp of engineering|cto|chief technology officer|tech(nical)? (lead\w*|director|co-?founder|architect\w*)|programmer|smart contracts?)\b/,
    weak: /\b(engineer|engineering|developer|software|programming|coding)\b/,
    skills: ["javascript", "typescript", "python", "java", "go", "rust", "c++", "c#", "php", "ruby", "swift", "kotlin", "react", "vue", "angular", "next.js", "node.js", "django", "rails", "graphql", "rest apis", "postgresql", "mongodb", "aws", "google cloud", "azure", "docker", "kubernetes", "terraform", "ci/cd", "git", "system design", "software architecture", "software engineering", "backend development", "frontend development", "full stack development", "mobile development", "react native", "flutter", "testing", "html", "css", "supabase", "firebase", "solidity", "web development", "devops", "technical leadership"],
    adjacent: ["data-ai", "games-3d"] },
  { id: "product-program", label: "Product & project management",
    strong: /\b(product (manag\w*|owner|lead|develop\w*|strateg\w*)|head of product|chief product|cpo|(program|project) manag\w*|scrum master|agile coach|delivery manager)\b/,
    skills: ["product management", "product strategy", "roadmapping", "agile", "scrum", "project management", "jira", "product development", "stakeholder management", "user stories", "program management"],
    adjacent: ["ops-finance-people", "engineering"] },
  { id: "sales-accounts", label: "Sales & accounts",
    strong: /\b(sales|account (executive|manager|director)|business development|bdr|sdr|partnerships? manager|customer success)\b/,
    skills: ["sales", "business development", "account management", "negotiation", "lead generation", "salesforce", "customer success", "partnerships"],
    adjacent: ["marketing"] },
  { id: "ops-finance-people", label: "Operations, finance & people",
    strong: /\b(operations|finance|accountant|bookkeep\w*|controller|recruit\w*|talent acquisition|human resources|hr (manager|business partner|generalist)|people ops|office manager|(executive|virtual) assistant|customer (support|service)|legal counsel|paralegal|compliance)\b/,
    skills: ["operations", "accounting", "bookkeeping", "financial modeling", "recruiting", "human resources", "customer support", "payroll", "excel"],
    adjacent: ["product-program"] },
];

const FIELD_BY_ID = new Map(FIELDS.map((f) => [f.id, f]));
export const fieldLabel = (id: FieldId | null): string => (id ? FIELD_BY_ID.get(id)?.label ?? id : "");

// ── normalising ────────────────────────────────────────────────────────────

const ALIASES: Record<string, string> = {
  js: "javascript", ts: "typescript", reactjs: "react", "react.js": "react", nodejs: "node.js", node: "node.js", nextjs: "next.js",
  golang: "go", py: "python", postgres: "postgresql", k8s: "kubernetes", gcp: "google cloud", "amazon web services": "aws",
  ml: "machine learning", ai: "artificial intelligence", "gen ai": "artificial intelligence", llms: "llm",
  ux: "ux design", ui: "ui design", "ui/ux": "ux design", "ux/ui": "ux design", "ui/ux design": "ux design", "ux/ui design": "ux design",
  "user experience design": "ux design", "user interface design": "ui design",
  ae: "after effects", "adobe after effects": "after effects", "adobe photoshop": "photoshop", ps: "photoshop", "adobe illustrator": "illustrator",
  "adobe indesign": "indesign", "adobe premiere": "premiere pro", "adobe premiere pro": "premiere pro", premiere: "premiere pro",
  c4d: "cinema 4d", davinci: "davinci resolve", "final cut": "final cut pro", fcp: "final cut pro", "adobe lightroom": "lightroom",
  ableton: "ableton live", logic: "logic pro", protools: "pro tools", "colour grading": "color grading",
  "software development": "software engineering", "backend": "backend development", "back-end development": "backend development",
  "frontend": "frontend development", "front-end development": "frontend development", "full-stack development": "full stack development",
  fullstack: "full stack development", "full stack": "full stack development", "3d modelling": "3d modeling", modelling: "modeling",
  "search engine optimization": "seo", "social media marketing": "social media", "social media management": "social media",
  "project manager": "project management", "product manager": "product management", "tech leadership": "technical leadership",
  "engineering leadership": "technical leadership", "apis": "rest apis", "api development": "rest apis", "rest api": "rest apis",
  "video production": "video editing", "motion design": "motion graphics", "sound engineering": "mixing", "music composition": "composition",
};

/** Words that describe a person, not a skill a listing can require: they match every posting and prove nothing. */
const SOFT = new Set([
  "communication", "teamwork", "leadership", "creative", "creativity", "hard working", "motivated", "passionate", "management",
  "problem solving", "time management", "organization", "organisation", "detail oriented", "collaboration", "adaptability", "work ethic",
  "critical thinking", "multitasking", "flexible", "team player", "fast learner", "strategy", "research", "planning",
]);

const DISPLAY: Record<string, string> = {
  javascript: "JavaScript", typescript: "TypeScript", "node.js": "Node.js", "next.js": "Next.js", postgresql: "PostgreSQL", mongodb: "MongoDB",
  aws: "AWS", sql: "SQL", seo: "SEO", "ux design": "UX design", "ui design": "UI design", vfx: "VFX", nlp: "NLP", llm: "LLM", html: "HTML",
  css: "CSS", php: "PHP", "ci/cd": "CI/CD", graphql: "GraphQL", "rest apis": "REST APIs", ugc: "UGC", "3d modeling": "3D modeling",
  "c++": "C++", "c#": "C#", "power bi": "Power BI", devops: "DevOps", tiktok: "TikTok", youtube: "YouTube", djing: "DJing", r: "R",
};

/** Lower-cased, accent-free, single-spaced. Keeps the characters skills are written with (C++, C#, Node.js, CI/CD). */
export function normText(input: string | null | undefined): string {
  return String(input ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+#./&' -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A skill as written on a Passport or in a listing, in its one canonical form. Empty when it is not a skill. */
export function normalizeSkill(raw: string | null | undefined): string {
  const text = normText(raw).replace(/^[.\-&' ]+|[.\-&' ]+$/g, "");
  if (text.length < 1 || text.length > 40) return "";
  const canon = ALIASES[text] ?? text;
  return SOFT.has(canon) ? "" : canon;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentionCache = new Map<string, RegExp>();

/** Skills too short or too common a word to be read out of running text. They count only as a tag, or in these spellings. */
const AMBIGUOUS: Record<string, RegExp> = {
  go: /(^|[^a-z0-9])(golang|go (developer|engineer|programmer|lang))($|[^a-z0-9])/,
  r: /(^|[^a-z0-9])(r programming|rstudio|r language)($|[^a-z0-9])/,
  swift: /(^|[^a-z0-9])(swift ?ui|swift (developer|engineer|programming)|ios)($|[^a-z0-9])/,
  sketch: /(^|[^a-z0-9])(sketch (app|and figma|or figma|figma)|figma (and |or |\/ ?)?sketch)/,
  unity: /(^|[^a-z0-9])(unity (3d|developer|engine|or unreal|and unreal)|unreal (or|and) unity)/,
  recording: /(^|[^a-z0-9])(studio|audio|music|sound|vocal) recording/,
  editing: /(^|[^a-z0-9])(copy|text|manuscript|line) ?editing/,
  testing: /(^|[^a-z0-9])(unit|automated|integration|software|qa) testing/,
  layout: /(^|[^a-z0-9])(page|print|editorial) layout/,
  sales: /(^|[^a-z0-9])sales (experience|background|skills|targets?)/,
  operations: /(^|[^a-z0-9])operations (management|experience)/,
  excel: /(^|[^a-z0-9])(microsoft|ms|advanced) excel/,
  agile: /(^|[^a-z0-9])agile (method\w*|environment|development|practices|team)/,
  git: /(^|[^a-z0-9])(git|github|gitlab)($|[^a-z0-9])/,
};

/** True when normalised `text` names `skill` as a whole word or phrase ("java" is not found in "javascript"). */
export function mentions(text: string, skill: string): boolean {
  if (!text || !skill) return false;
  const special = AMBIGUOUS[skill];
  if (special) return special.test(text);
  if (skill.length < 3 && !/[+#]/.test(skill)) return false;
  let re = mentionCache.get(skill);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9+#])${esc(skill)}($|[^a-z0-9+#])`);
    mentionCache.set(skill, re);
  }
  return re.test(text);
}

export function displaySkill(canon: string): string {
  return DISPLAY[canon] ?? canon.replace(/(^|\s)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/** The field a job title, a role or a skill names, with how strongly (10 names it, 5 hints at it), or null. */
export function fieldOf(text: string | null | undefined): { id: FieldId; weight: number } | null {
  const t = normText(text);
  if (!t) return null;
  let best: { id: FieldId; weight: number } | null = null;
  for (const f of FIELDS) {
    const weight = f.strong.test(t) ? 10 : f.weak?.test(t) ? 5 : 0;
    if (weight > (best?.weight ?? 0)) best = { id: f.id, weight };
  }
  return best;
}

const SKILL_FIELD = new Map<string, FieldId>();
for (const f of FIELDS) for (const s of f.skills) if (!SKILL_FIELD.has(s)) SKILL_FIELD.set(s, f.id);
const VOCABULARY = Array.from(SKILL_FIELD.keys());

// ── the Passport ───────────────────────────────────────────────────────────

export interface PassportInput {
  role?: string | null;
  sub_roles?: string[] | null;
  /** Professional skills: what the person says they do for work. */
  skills?: string[] | null;
  /** Passion skills and interests: what they like. Never treated as professional ability. */
  interests?: string[] | null;
  /** Roles held on credits and past projects. */
  experience_roles?: string[] | null;
  /** Whole years between the earliest dated credit and now; null when the Passport has no dated credit. */
  experience_years?: number | null;
}

export interface HeldField {
  id: FieldId;
  weight: number;
  /** Held on a role or a credit. False when only skills point to it: weaker evidence, scored lower. */
  byRole: boolean;
  /** Where on the Passport this comes from, in words that can be shown. */
  evidence: string[];
}

export interface PassportModel {
  /** Fields the person holds, strongest first. */
  fields: HeldField[];
  primary: FieldId | null;
  /** Canonical skill -> the label the person wrote. */
  skills: Map<string, string>;
  interests: Map<string, string>;
  interestFields: Set<FieldId>;
  /** The role and sub-roles without seniority words, for a literal title match when no field names the craft. */
  rolePhrases: string[];
  years: number | null;
  /** Nothing to match on at all: no role that names work, no professional skill, no credit. */
  empty: boolean;
}

const GENERIC_ROLES = new Set(["creative", "creator", "freelancer", "freelance", "professional", "artist", "other", "founder", "co-founder", "cofounder", "ceo", "owner", "entrepreneur", "student", "member", "user", "new user"]);
const LEVEL_WORDS = /\b(senior|junior|lead|head|principal|staff|chief|associate|assistant|intern|trainee|mid|sr|jr|freelance|remote|contract|part[- ]time|full[- ]time)\b/g;
const HELD_AT = 2;

function rolePhrase(raw: string | null | undefined): string {
  const t = normText(raw).replace(LEVEL_WORDS, " ").replace(/\s+/g, " ").trim();
  return t.length >= 4 && t.length <= 40 && !GENERIC_ROLES.has(t) ? t : "";
}

export function buildPassport(input: PassportInput): PassportModel {
  const weights = new Map<FieldId, HeldField>();
  const add = (id: FieldId, by: number, evidence: string, byRole = true) => {
    const held = weights.get(id) ?? { id, weight: 0, byRole: false, evidence: [] };
    held.weight += by;
    held.byRole = held.byRole || byRole;
    if (!held.evidence.includes(evidence) && held.evidence.length < 4) held.evidence.push(evidence);
    weights.set(id, held);
  };

  const role = (input.role ?? "").trim();
  const roleField = fieldOf(role);
  if (roleField && !GENERIC_ROLES.has(normText(role))) add(roleField.id, roleField.weight >= 10 ? 4 : 3, `your role, ${role}`);

  for (const sub of (input.sub_roles ?? []).slice(0, 8)) {
    const f = fieldOf(sub);
    if (f && !GENERIC_ROLES.has(normText(sub))) add(f.id, f.weight >= 10 ? 3 : 2, `your role, ${sub}`);
  }

  for (const r of Array.from(new Set((input.experience_roles ?? []).map((x) => (x ?? "").trim()).filter(Boolean))).slice(0, 12)) {
    const f = fieldOf(r);
    if (f && f.weight >= 10 && !GENERIC_ROLES.has(normText(r))) add(f.id, 2, `your credit as ${r}`);
  }

  const skills = new Map<string, string>();
  const perField = new Map<FieldId, number>();
  for (const raw of (input.skills ?? []).slice(0, 40)) {
    const canon = normalizeSkill(raw);
    if (!canon || skills.has(canon)) continue;
    skills.set(canon, String(raw).trim());
    const id = SKILL_FIELD.get(canon) ?? (fieldOf(canon)?.weight === 10 ? fieldOf(canon)!.id : null);
    if (!id) continue;
    const n = (perField.get(id) ?? 0) + 1;
    perField.set(id, n);
    // One skill is a hint; two or more in the same field are evidence of it. Never more than three points from skills alone.
    if (n <= 3) add(id, 1, `your skill ${String(raw).trim()}`, false);
  }

  const interests = new Map<string, string>();
  const interestFields = new Set<FieldId>();
  for (const raw of (input.interests ?? []).slice(0, 40)) {
    const canon = normalizeSkill(raw);
    if (!canon || skills.has(canon) || interests.has(canon)) continue;
    interests.set(canon, String(raw).trim());
    const id = SKILL_FIELD.get(canon) ?? fieldOf(canon)?.id;
    if (id) interestFields.add(id);
  }

  const fields = Array.from(weights.values()).filter((f) => f.weight >= HELD_AT).sort((a, b) => b.weight - a.weight);
  const rolePhrases = Array.from(new Set([role, ...(input.sub_roles ?? [])].map(rolePhrase).filter(Boolean)));
  for (const f of fields) interestFields.delete(f.id);
  const years = typeof input.experience_years === "number" && Number.isFinite(input.experience_years) && input.experience_years >= 0 ? Math.floor(input.experience_years) : null;

  return {
    fields, primary: fields[0]?.id ?? null, skills, interests, interestFields, rolePhrases, years,
    empty: fields.length === 0 && skills.size === 0 && rolePhrases.length === 0,
  };
}

// ── the listing ────────────────────────────────────────────────────────────

export interface ListingInput {
  title: string;
  description?: string | null;
  tags?: string[] | null;
  company?: string | null;
}

export interface ListingModel {
  field: FieldId | null;
  /** How sure the title is about that field: 10 names it, 5 hints. */
  fieldWeight: number;
  /** Skills the listing says it needs: in its title, or in a sentence that states a requirement. */
  required: string[];
  /** Other skills it names: tags, nice-to-haves, mentions. */
  listed: string[];
  minYears: number | null;
  level: "intern" | "junior" | "senior" | "lead" | null;
  title: string;
}

const MANDATORY = /\b(must|required|requirements?|minimum|essential|need(s|ed)? to|you (have|bring|are|know)|proficien\w*|expert\w*|strong (knowledge|experience|command|understanding|background|skills?)|experience (with|in|using|of)|fluent|hands[- ]on|\d{1,2}\s*\+?\s*(years?|yrs?))\b/;
const OPTIONAL = /\b(nice to have|nice-to-have|bonus|a plus|is a plus|preferred|ideally|desirable|advantage|optional|familiarity with)\b/;

export function analyzeListing(input: ListingInput, extraSkills: Iterable<string> = []): ListingModel {
  const title = normText(input.title);
  const tags = (input.tags ?? []).map((t) => normalizeSkill(t)).filter(Boolean);
  const tagText = tags.join(" , ");
  const body = String(input.description ?? "");
  // A full stop ends a sentence only before a space: "Node.js" and "Next.js" stay whole.
  const segments = body.split(/\n|[;•·]|\.(?=\s|$)/).map(normText).filter(Boolean);

  const titled = fieldOf(title);
  const tagged = titled ? null : fieldOf(tagText);
  const field = titled?.id ?? tagged?.id ?? null;
  const fieldWeight = titled?.weight ?? (tagged ? Math.min(5, tagged.weight) : 0);

  const candidates = new Set<string>(VOCABULARY);
  for (const s of extraSkills) candidates.add(s);

  const required = new Set<string>();
  const listed = new Set<string>();
  let minYears: number | null = null;
  // Which sentences state a requirement, and which only a preference.
  const kinds = segments.map((seg) => (OPTIONAL.test(seg) ? "optional" : MANDATORY.test(seg) ? "mandatory" : "plain"));
  segments.forEach((seg, i) => {
    if (kinds[i] !== "mandatory") return;
    for (const m of seg.matchAll(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)/g)) {
      const n = Number(m[1]);
      if (n > 0 && n <= 20) minYears = Math.max(minYears ?? 0, n);
    }
  });
  const whole = segments.join(" | ");
  for (const skill of candidates) {
    if (mentions(title, skill)) { required.add(skill); continue; }
    if (tags.includes(skill)) listed.add(skill);
    // Looked for once in the whole text, and sentence by sentence only when it is there.
    if (!mentions(whole, skill)) continue;
    if (segments.some((seg, i) => kinds[i] === "mandatory" && mentions(seg, skill))) { required.add(skill); listed.delete(skill); }
    else listed.add(skill);
  }

  const level = /\b(intern|internship|trainee|apprentice)\b/.test(title) ? "intern"
    : /\b(junior|jr|entry[- ]level|graduate)\b/.test(title) ? "junior"
    : /\b(lead|head|director|principal|staff|vp|chief)\b/.test(title) ? "lead"
    : /\b(senior|sr)\b/.test(title) ? "senior" : null;

  return { field, fieldWeight, required: Array.from(required), listed: Array.from(listed), minYears, level, title };
}

// ── the match ──────────────────────────────────────────────────────────────

export type Relation = "direct" | "role" | "adjacent" | "skills" | "unknown";
export type Confidence = "high" | "medium" | "low";
export type Verdict = "strong" | "good" | "possible";

export interface MatchContext {
  /** Place fit, worked out by the caller (it knows the person's places and whether they travel). */
  locationBonus?: number;
  locationNote?: string;
  /** Days since the board says it was posted; null when the board does not say. */
  ageDays?: number | null;
  /** Roles the person asked Scout for, in their own words. */
  wantedRoles?: string[] | null;
  hasPay?: boolean;
  /** What the person did with earlier recommendations, per field: a nudge to the order, never a change to who they are. */
  feedback?: Partial<Record<FieldId, { saved?: number; applied?: number; dismissed?: number }>>;
}

export interface MatchBreakdown {
  role: number; skills: number; requirements: number; experience: number; location: number; freshness: number; preferences: number; feedback: number;
}

export interface MatchResult {
  include: boolean;
  /** Why it is left out, when it is: for logs and tests, never shown as a judgement of the person. */
  excludedBecause?: "passport_empty" | "other_field" | "interest_only" | "requirements_unmet" | "no_evidence";
  score: number;
  verdict: Verdict;
  confidence: Confidence;
  relation: Relation;
  field: FieldId | null;
  fieldLabel: string;
  /** The person's own skills that the listing names, as they wrote them. */
  matchedSkills: string[];
  /** Requirements the Passport meets. */
  satisfied: string[];
  /** Requirements the Passport does not show. */
  missing: string[];
  /** What the listing asks that the Passport cannot answer either way. */
  unverified: string[];
  /** One short sentence per reason, in order of weight. Only facts found on the Passport and in the listing. */
  why: string[];
  breakdown: MatchBreakdown;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const list = (items: string[], max = 3) => items.slice(0, max).join(", ");

export function matchListing(passport: PassportModel, listingInput: ListingInput | ListingModel, ctx: MatchContext = {}): MatchResult {
  const listing = "required" in listingInput ? listingInput : analyzeListing(listingInput, passport.skills.keys());
  const breakdown: MatchBreakdown = { role: 0, skills: 0, requirements: 0, experience: 0, location: 0, freshness: 0, preferences: 0, feedback: 0 };
  const base = { field: listing.field, fieldLabel: fieldLabel(listing.field), matchedSkills: [] as string[], satisfied: [] as string[], missing: [] as string[], unverified: [] as string[], why: [] as string[], breakdown };
  const out = (extra: Partial<MatchResult> & Pick<MatchResult, "include">): MatchResult =>
    ({ score: 0, verdict: "possible", confidence: "low", relation: "unknown", ...base, ...extra });

  if (passport.empty) return out({ include: false, excludedBecause: "passport_empty" });

  const label = (canon: string) => passport.skills.get(canon) ?? displaySkill(canon);
  const has = (canon: string) => passport.skills.has(canon);
  const metRequired = listing.required.filter(has);
  const metListed = listing.listed.filter(has);
  const missingRequired = listing.required.filter((s) => !has(s));
  const named = listing.required.length + listing.listed.length;
  const knowsSkills = passport.skills.size > 0;
  base.matchedSkills = [...metRequired, ...metListed].map(label);
  base.satisfied = metRequired.map(label);

  // 1. Is this the person's kind of work?
  const held = listing.field ? passport.fields.find((f) => f.id === listing.field) : undefined;
  const literal = passport.rolePhrases.find((p) => mentions(listing.title, p));
  const adjacentTo = !held && listing.field
    ? passport.fields.find((f) => FIELD_BY_ID.get(f.id)!.adjacent.includes(listing.field!) || FIELD_BY_ID.get(listing.field!)!.adjacent.includes(f.id))
    : undefined;
  const matched = metRequired.length + metListed.length;
  const wanted = (ctx.wantedRoles ?? []).map(rolePhrase).filter(Boolean).find((p) => mentions(listing.title, p));

  let relation: Relation;
  if (held) {
    relation = "direct";
    // A role or a credit is the strongest evidence of a field; skills alone point to it less firmly.
    breakdown.role = held.byRole ? (held.id === passport.primary ? 45 : 39) : held.weight >= 3 ? 36 : 32;
    if (listing.fieldWeight < 10) breakdown.role -= 6;
    base.why.push(`In your field, ${base.fieldLabel}: ${held.byRole ? held.evidence[0] : `your skills ${list(held.evidence.map((e) => e.replace(/^your skill /, "")))}`}`);
  } else if (literal) {
    relation = "role";
    breakdown.role = 42;
    base.why.push(`Names your role, “${literal}”`);
  } else if (wanted) {
    // Asked for by name in Scout's own preferences: shown, and said to be outside what the Passport shows.
    relation = "role";
    breakdown.role = 34;
    base.why.push(`A role you asked Scout for, “${wanted}”`);
    base.unverified.push(`Your Passport does not show ${base.fieldLabel || "this kind of work"} yet`);
  } else if (adjacentTo) {
    relation = "adjacent";
    breakdown.role = 24;
    base.why.push(`${base.fieldLabel} is next to your field, ${fieldLabel(adjacentTo.id)}`);
  } else if (matched >= 2 && named > 0 && (2 * metRequired.length + metListed.length) / (2 * listing.required.length + listing.listed.length) >= 0.5) {
    relation = "skills";
    breakdown.role = 14;
    base.why.push(listing.field ? `Outside your usual field, but it asks for skills you list` : `Asks for skills you list`);
  } else if (listing.field && passport.interestFields.has(listing.field)) {
    // An interest is not a professional skill: it is never a reason to recommend a job.
    return out({ include: false, excludedBecause: "interest_only" });
  } else {
    return out({ include: false, excludedBecause: listing.field ? "other_field" : "no_evidence", relation: "unknown" });
  }

  // 2. Skills the listing names, against the skills the Passport lists.
  if (named === 0) {
    breakdown.skills = 12;
  } else if (!knowsSkills) {
    breakdown.skills = 12;
    if (listing.required.length) base.unverified.push(`Asks for ${list(listing.required.map(displaySkill))}: your Passport lists no skills yet`);
  } else {
    const coverage = (2 * metRequired.length + metListed.length) / (2 * listing.required.length + listing.listed.length);
    breakdown.skills = Math.round(30 * coverage);
    // 3. What it requires and the Passport does not show.
    breakdown.requirements = -Math.min(12, missingRequired.length * 4);
    base.missing = missingRequired.map(displaySkill);
    if (base.matchedSkills.length) base.why.push(`Matches your ${list(base.matchedSkills)}`);
    if (listing.required.length >= 3 && metRequired.length === 0 && relation !== "direct" && relation !== "role") {
      return out({ include: false, excludedBecause: "requirements_unmet", relation });
    }
  }

  // 4. Experience the listing asks for.
  if (listing.minYears !== null) {
    if (passport.years === null) base.unverified.push(`Asks for ${listing.minYears}+ years of experience: your Passport has no dated credits to check it against`);
    else if (passport.years >= listing.minYears) { breakdown.experience = 6; base.satisfied.push(`${listing.minYears}+ years of experience`); }
    else if (passport.years < listing.minYears - 1) { breakdown.experience = -10; base.missing.push(`${listing.minYears}+ years of experience (your credits span ${passport.years})`); }
  } else if (listing.level === "lead" && passport.years !== null && passport.years < 2) {
    breakdown.experience = -6;
    base.unverified.push("A lead role: your credits span less than two years");
  }

  // 5. Place, freshness, what the person asked for, what they did before.
  breakdown.location = clamp(Math.round(ctx.locationBonus ?? 0), -12, 8);
  const age = ctx.ageDays;
  breakdown.freshness = age === null || age === undefined ? 1 : age <= 2 ? 8 : age <= 7 ? 6 : age <= 14 ? 3 : 0;
  breakdown.preferences = (wanted ? 4 : 0) + (ctx.hasPay ? 2 : 0);
  if (wanted && !base.why.some((w) => w.startsWith("A role you asked"))) base.why.push(`A role you asked Scout for, “${wanted}”`);
  const fb = listing.field ? ctx.feedback?.[listing.field] : undefined;
  if (fb) {
    const liked = (fb.saved ?? 0) * 2 + (fb.applied ?? 0) * 3;
    breakdown.feedback = liked > 0 ? Math.min(5, liked) : (fb.dismissed ?? 0) >= 2 ? -Math.min(6, (fb.dismissed ?? 0) * 2) : 0;
    if (breakdown.feedback > 0) base.why.push(`You saved or applied to ${base.fieldLabel} gigs before`);
  }
  if (ctx.locationNote) base.why.push(ctx.locationNote);

  let score = Object.values(breakdown).reduce((a, b) => a + b, 0);
  // Weak evidence stays weak, whatever else lines up.
  if (relation === "skills") score = Math.min(score, 72);
  if (relation === "adjacent") score = Math.min(score, 78);
  score = clamp(Math.round(score), 0, 97);

  const strongSkills = named > 0 && knowsSkills && metRequired.length >= Math.max(1, Math.ceil(listing.required.length / 2));
  const confidence: Confidence =
    (relation === "direct" || relation === "role") && (strongSkills || (named === 0 && listing.fieldWeight >= 10)) && base.missing.length <= 1 ? "high"
    : relation === "direct" || relation === "role" || (relation === "adjacent" && strongSkills) || (relation === "skills" && strongSkills) ? "medium"
    : "low";
  const verdict: Verdict = score >= 75 && confidence === "high" ? "strong" : score >= 60 && confidence !== "low" ? "good" : "possible";

  return out({ include: true, score, verdict, confidence, relation });
}

/** The match as one stored sentence ("In your field … · Matches your … · Missing: …"), for `fit_reason`. No dates: they go stale. */
export function matchSentence(m: MatchResult): string {
  const bits = [...m.why];
  if (m.missing.length) bits.push(`Not on your Passport: ${list(m.missing, 4)}`);
  return bits.length ? `${bits.join(" · ")}.` : "";
}
