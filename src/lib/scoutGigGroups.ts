import { categoryOf, classifyOpportunity, type CategoryId } from "@/lib/opportunityTaxonomy";

/** A list this short stays one rail: grouping a handful of cards only adds headings. */
export const GROUPING_THRESHOLD = 12;

export interface GigGroup<T> {
  id: CategoryId;
  label: string;
  items: T[];
}

interface Groupable {
  title: string;
  description?: string | null;
  location?: string | null;
  fit_score: number;
}

/**
 * Splits a long list of scouted gigs into one group per craft, with the taxonomy Scout's "All sources" tab already uses, so a
 * hundred gigs read as "Modeling & talent 14, Photography 9 ..." instead of one endless rail.
 * Inside a group the incoming order is kept (the list already arrives best fit first). Groups are ordered by their best fit, so the
 * person's own craft comes first. With the Passport's fields (`own`), those groups lead in the Passport's order; after them, creative
 * families come before the others and a tie goes to the taxonomy's own order. "Everything else" is last.
 */
export function groupGigsByCraft<T extends Groupable>(gigs: T[], own: readonly string[] = []): GigGroup<T>[] {
  const byId = new Map<CategoryId, GigGroup<T> & { best: number }>();
  for (const gig of gigs) {
    const { category } = classifyOpportunity({ title: gig.title, excerpt: gig.description ?? null, location: gig.location ?? null });
    const def = categoryOf(category);
    const group = byId.get(category) ?? { id: category, label: def.label, items: [], best: -1 };
    group.items.push(gig);
    group.best = Math.max(group.best, gig.fit_score);
    byId.set(category, group);
  }
  return [...byId.values()]
    .sort((a, b) => {
      // The person's own fields first, in the order their Passport holds them: an engineer opens on Engineering, not on Design.
      const mine = (id: string) => { const at = own.indexOf(id); return at < 0 ? Infinity : at; };
      if (mine(a.id) !== mine(b.id)) return mine(a.id) - mine(b.id);
      if (a.id === "other" || b.id === "other") return a.id === "other" ? 1 : -1;
      const creative = Number(categoryOf(b.id).group === "creative") - Number(categoryOf(a.id).group === "creative");
      return creative || b.best - a.best || categoryOf(a.id).order - categoryOf(b.id).order;
    })
    .map(({ best: _best, ...group }) => group);
}
