// Starting points for a service. A template is configuration: some wording, a length, and the questions a client answers when they ask for a
// quote. Nothing about a trade is built into the code; tattoo is the first template the pilot uses, the others are the same shape.
export type Vertical = "tattoo" | "hair_makeup" | "photography" | "other";

export interface TemplateQuestion { key: string; label: string; type: "text" | "textarea" | "select"; required?: boolean; options?: string[]; placeholder?: string }
export interface ServiceTemplate {
  id: string; vertical: Vertical; label: string; kind: "fixed" | "quote";
  title: string; description: string; durationMinutes: number; bufferAfterMinutes: number; depositShare: number; cancellationPolicy: string; questions: TemplateQuestion[];
}

const POLICY_48H = "Free changes and cancellation up to 48 hours before your time. Later than that, or no-shows, the deposit is kept.";

export const SERVICE_TEMPLATES: ServiceTemplate[] = [
  { id: "tattoo-flash", vertical: "tattoo", label: "Tattoo: small piece", kind: "fixed", title: "Small tattoo", description: "A small piece from my flash or a simple design, up to about 8 cm.", durationMinutes: 120, bufferAfterMinutes: 15, depositShare: 0.2, cancellationPolicy: POLICY_48H, questions: [] },
  { id: "tattoo-custom", vertical: "tattoo", label: "Tattoo: custom piece (quote)", kind: "quote", title: "Custom tattoo", description: "A piece designed for you. Tell me your idea and I'll reply with a quote.", durationMinutes: 240, bufferAfterMinutes: 30, depositShare: 0.2, cancellationPolicy: POLICY_48H,
    questions: [
      { key: "idea", label: "Describe what you have in mind", type: "textarea", required: true, placeholder: "Subject, mood, anything that matters to you" },
      { key: "placement", label: "Where on your body?", type: "text", required: true },
      { key: "size", label: "Approximate size", type: "text", placeholder: "For example 10 cm" },
      { key: "style", label: "Style", type: "text", placeholder: "For example fine-line, botanical" },
      { key: "first_tattoo", label: "Is this your first tattoo?", type: "select", options: ["Yes", "No"] },
    ] },
  { id: "hair-cut", vertical: "hair_makeup", label: "Hair: cut and style", kind: "fixed", title: "Cut and style", description: "A cut and finish tailored to you.", durationMinutes: 60, bufferAfterMinutes: 10, depositShare: 0, cancellationPolicy: "Free changes up to 24 hours before your time.", questions: [] },
  { id: "makeup-event", vertical: "hair_makeup", label: "Makeup: event (quote)", kind: "quote", title: "Event makeup", description: "Makeup for a wedding, shoot or event. Tell me about it and I'll quote.", durationMinutes: 120, bufferAfterMinutes: 15, depositShare: 0.3, cancellationPolicy: POLICY_48H,
    questions: [
      { key: "event", label: "What is the occasion?", type: "text", required: true },
      { key: "date", label: "Date and place", type: "text", required: true },
      { key: "people", label: "How many people?", type: "text" },
    ] },
  { id: "photo-session", vertical: "photography", label: "Photography: portrait session", kind: "fixed", title: "Portrait session", description: "A relaxed portrait session with edited images.", durationMinutes: 90, bufferAfterMinutes: 15, depositShare: 0.3, cancellationPolicy: POLICY_48H, questions: [] },
  { id: "photo-project", vertical: "photography", label: "Photography: project (quote)", kind: "quote", title: "Photography project", description: "Events, brands or special projects. Tell me what you need.", durationMinutes: 240, bufferAfterMinutes: 30, depositShare: 0.3, cancellationPolicy: POLICY_48H,
    questions: [
      { key: "brief", label: "What do you need photographed?", type: "textarea", required: true },
      { key: "date", label: "Date and place", type: "text" },
      { key: "usage", label: "Where will the images be used?", type: "text" },
    ] },
];

export function slugify(text: string): string {
  const slug = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug.length >= 2 ? slug : "service";
}

/** A deposit suggestion in whole rupiah, rounded to the nearest 10,000 and never above the price. */
export function suggestDeposit(price: number, share: number): number {
  if (!(price > 0) || share <= 0) return 0;
  return Math.min(price, Math.round((price * share) / 10_000) * 10_000);
}
