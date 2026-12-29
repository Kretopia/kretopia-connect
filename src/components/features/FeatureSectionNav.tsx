import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface FeatureSectionItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint?: string;
  /** Things waiting for the person in this section. Nothing is drawn for none. */
  waiting?: { count: number; label: string };
}

/** One compact, keyboard-accessible section switcher for Scout and Match. */
export function FeatureSectionNav({ items, value, onChange, label }: {
  items: FeatureSectionItem[]; value: string; onChange: (id: string) => void; label: string;
}) {
  return <Tabs value={value} onValueChange={onChange} className="min-w-0 max-w-full">
    <TabsList aria-label={label} className="h-auto max-w-full justify-start gap-1 overflow-x-auto rounded-full border border-border bg-card p-1 [scrollbar-width:none]">
      {items.map(({ id, label: text, icon: Icon, hint, waiting }) => // The panel is drawn by the page, not by Radix, so there is no element for aria-controls to name: a dangling id is invalid ARIA.
      <TabsTrigger key={id} value={id} title={hint} aria-controls={undefined}
        className="min-h-10 shrink-0 gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-border">
        <Icon className="h-3.5 w-3.5" />{text}
        {waiting && waiting.count > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold tabular-nums text-primary-foreground">
          <span aria-hidden>{waiting.count > 99 ? "99+" : waiting.count}</span><span className="sr-only">{`, ${waiting.count} ${waiting.label}`}</span>
        </span>}
      </TabsTrigger>)}
    </TabsList>
  </Tabs>;
}