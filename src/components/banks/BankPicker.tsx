import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BankLogo } from "@/components/banks/BankLogo";
import { ONLINE_BANKS, POPULAR_BANKS, searchBanks, type BankEntry } from "@/lib/banks/bankRegistry";

interface BankPickerProps {
  id?: string;
  /** The text in the field: a bank's name once one is picked, or whatever the person is typing. */
  value: string;
  /** The suggestion the person chose, if any. */
  picked: BankEntry | null;
  onChange: (text: string) => void;
  onPick: (bank: BankEntry | null) => void;
  placeholder?: string;
}

const kindLabel = (bank: BankEntry) => (bank.kind === "online" ? "Online bank" : bank.country);

/**
 * The bank field for "Add your bank": the bank's tile shows as soon as what is typed points at one, and a list of
 * banks follows the typing (household names and online banks first, before anything is typed). A bank that is not in
 * the list is typed in as usual and shown generically: the field never guesses.
 */
export function BankPicker({ id, value, picked, onChange, onPick, placeholder = "Search your bank" }: BankPickerProps) {
  const autoId = useId();
  const inputId = id ?? `${autoId}-bank`;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const typed = value.trim();
  const matches = useMemo(() => (typed ? searchBanks(typed) : []), [typed]);
  // Before anything is typed: two short groups. While typing: the matches, best first.
  const groups = useMemo(
    () => (typed ? [{ label: "Matching banks", banks: matches }] : [{ label: "Popular banks", banks: POPULAR_BANKS }, { label: "Online banks", banks: ONLINE_BANKS }]),
    [typed, matches],
  );
  const flat = useMemo(() => groups.flatMap((g) => g.banks), [groups]);
  const tileBank = picked ?? matches[0] ?? null;

  const choose = (bank: BankEntry) => {
    onPick(bank);
    onChange(bank.name);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(flat.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && flat[active]) {
      e.preventDefault();
      choose(flat[active]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  let index = -1;
  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <BankLogo bank={tileBank} size="md" className={cn(!picked && tileBank && "opacity-80")} />
        <Input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && flat[active] ? `${inputId}-opt-${flat[active].id}` : undefined}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            // Typing again after a choice makes it a new search.
            if (picked && e.target.value !== picked.name) onPick(null);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="h-12"
        />
      </div>

      {open && flat.length > 0 && (
        <div
          id={listId}
          role="listbox"
          aria-label="Bank suggestions"
          // Mouse down is cancelled so the field keeps focus until the choice lands.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-lg"
        >
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
              {group.banks.map((bank) => {
                index += 1;
                const selected = index === active;
                return (
                  <div
                    key={bank.id}
                    id={`${inputId}-opt-${bank.id}`}
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActive(flat.indexOf(bank))}
                    onClick={() => choose(bank)}
                    className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5", selected ? "bg-accent text-accent-foreground" : "hover:bg-accent/60")}
                  >
                    <BankLogo bank={bank} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{bank.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{kindLabel(bank)}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {open && typed && matches.length === 0 && (
        <p role="status" className="mt-1.5 text-xs text-muted-foreground">
          No suggestion for “{typed}”. Keep typing: your IBAN below still names the bank when it can.
        </p>
      )}
    </div>
  );
}
