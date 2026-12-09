import { AlertCircle, ArrowDownLeft, ArrowRight, ArrowUpRight, Clock, FileText, Receipt, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/krePayMoney";
import type { SampleFlow } from "@/lib/krePaySamples";
import type { TimelineItem } from "@/lib/krePayOverview";

const KIND_ICON: Record<TimelineItem["kind"], LucideIcon> = {
  "invoice-paid": ArrowDownLeft,
  "invoice-overdue": AlertCircle,
  "invoice-draft": FileText,
  "invoice-open": Clock,
  expense: Receipt,
};

const rowShell = "flex min-h-14 w-full items-center gap-3 rounded-xl border border-border/50 bg-card/60 px-3 py-2 text-left";

/** An invoice or expense the person recorded in Kretopia, with its amount in its own currency. */
export function TimelineRow({ item }: { item: TimelineItem }) {
  const Icon = KIND_ICON[item.kind];
  const income = item.kind === "invoice-paid";
  const amount = item.currency ? fmtMoney(item.amount, item.currency) : null;
  return (
    <li className={rowShell} data-activity="record">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-muted", item.kind === "invoice-overdue" ? "text-destructive" : income ? "text-success" : "text-muted-foreground")}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.title}</p>
        {item.detail && <p className="truncate text-xs text-muted-foreground">{item.detail}</p>}
      </div>
      <div className="shrink-0 text-right">
        {amount ? (
          <p className={cn("text-sm font-semibold", income && "text-success")}>{item.kind === "expense" ? "−" : ""}{amount}</p>
        ) : (
          <p className="text-xs text-muted-foreground">No currency</p>
        )}
        <time className="text-[11px] text-muted-foreground" dateTime={item.at}>
          {new Date(item.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </time>
      </div>
    </li>
  );
}

export interface WalletRowData {
  id: string;
  type: string;
  description: string | null;
  status: string | null;
  created_at: string | null;
}

/** A wallet movement. Its currency is not recorded, so its amount is not shown rather than guessed. Opens its detail. */
export function WalletRow({ tx, onOpen }: { tx: WalletRowData; onOpen: () => void }) {
  const income = tx.type.includes("earned") || tx.type.includes("received");
  return (
    <li>
      <button type="button" onClick={onOpen} className={cn(rowShell, "transition-colors hover:bg-accent/40")} data-activity="wallet">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", income ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
          {income ? <ArrowDownLeft className="h-4 w-4" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{tx.description || tx.type}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><Wallet className="h-3 w-3" aria-hidden="true" /> Wallet{tx.status ? ` · ${tx.status}` : ""}</span>
        </span>
        <time className="shrink-0 text-[11px] text-muted-foreground" dateTime={tx.created_at ?? undefined}>
          {tx.created_at ? new Date(tx.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Date unavailable"}
        </time>
      </button>
    </li>
  );
}

/** A labelled example line. Never real, never saved, never counted. */
export function SampleRow({ sample }: { sample: SampleFlow }) {
  const income = sample.direction === "in";
  const at = new Date(Date.now() - sample.daysAgo * 86_400_000);
  return (
    <li className={cn(rowShell, "border-dashed")} data-example="true">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", income ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
        {income ? <ArrowDownLeft className="h-4 w-4" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium">
          <span>{sample.from}</span>
          <ArrowRight className="h-3 w-3 text-muted-foreground" aria-label="to" />
          <span>{sample.to}</span>
          <span className="rounded-full border border-border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Example</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">{sample.detail}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("text-sm font-semibold", income ? "text-success" : "text-destructive")}>
          {income ? "+" : "−"}{fmtMoney(sample.amount, sample.currency)}
        </p>
        <time className="text-[11px] text-muted-foreground" dateTime={at.toISOString()}>
          {sample.status} · {at.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </time>
      </div>
    </li>
  );
}
