import { Landmark } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BankEntry } from "@/lib/banks/bankRegistry";

// Local files only: src/assets/banks/<id>.(svg|png|webp), with an optional <id>-dark variant.
const FILES = import.meta.glob("/src/assets/banks/*.{svg,png,webp}", { eager: true, import: "default" }) as Record<string, string>;

const fileFor = (name: string): string | undefined =>
  Object.entries(FILES).find(([path]) => path.replace(/^.*\/([^/]+)\.[a-z]+$/, "$1") === name)?.[1];

const monogram = (name: string) => {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "").slice(0, 2)).toUpperCase();
};

const SIZES = { sm: "size-8 rounded-lg text-[11px]", md: "size-12 rounded-xl text-sm", lg: "size-14 rounded-2xl text-base" } as const;

interface BankLogoProps {
  bank: BankEntry | null;
  size?: keyof typeof SIZES;
  className?: string;
}

/** A fixed square tile: the bank's own mark when we hold it, otherwise a monogram; a generic icon for an unknown bank. */
export function BankLogo({ bank, size = "md", className }: BankLogoProps) {
  const tile = cn("relative grid shrink-0 place-items-center overflow-hidden border border-border/60", SIZES[size], className);
  if (!bank) {
    return (
      <span className={cn(tile, "bg-muted text-muted-foreground")} role="img" aria-label="Bank account">
        <Landmark className="size-1/2" aria-hidden="true" />
      </span>
    );
  }
  const light = fileFor(bank.id);
  const dark = fileFor(`${bank.id}-dark`);
  if (!light) {
    // No logo file yet: the bank's initials on its brand colour (or Kretopia's tint). Dropping <id>.svg into src/assets/banks replaces this.
    return (
      <span
        className={cn(tile, bank.color ? "font-semibold text-white" : "bg-primary/10 font-semibold text-primary")}
        style={bank.color ? { backgroundColor: bank.color } : undefined}
        role="img"
        aria-label={bank.name}
      >
        {monogram(bank.name)}
      </span>
    );
  }
  return (
    <span className={cn(tile, dark ? "bg-white dark:bg-card" : "bg-white")} role="img" aria-label={bank.name}>
      <img src={light} alt="" width={48} height={48} loading="lazy" decoding="async" className={cn("size-full object-contain p-1.5", dark && "dark:hidden")} />
      {dark && <img src={dark} alt="" width={48} height={48} loading="lazy" decoding="async" className="hidden size-full object-contain p-1.5 dark:block" />}
    </span>
  );
}
