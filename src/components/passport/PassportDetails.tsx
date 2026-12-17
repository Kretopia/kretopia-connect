import type { ReactNode } from "react";
import { ArrowUpRight, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { passportDetailsIsEmpty, type PassportDetails as Details } from "@/lib/passport/passportDetails";

interface PassportDetailsProps {
  details: Details;
  /** The owner's edit action, passed only on the private Passport: it opens Edit Profile, where these fields live. */
  onEdit?: () => void;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="passport-frame p-4">
      <p className="passport-label mb-3">{title}</p>
      {children}
    </div>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/**
 * What Edit Profile holds (Basics, Rates, Links), set out once on the Passport: identity as labelled fields, rates as large figures,
 * links as a grid. White frames and figures only. A visitor sees only the groups that have something in them; the owner also sees what
 * is still missing.
 */
export function PassportDetails({ details, onEdit }: PassportDetailsProps) {
  if (passportDetailsIsEmpty(details) && !onEdit) return null;
  const show = (filled: boolean) => filled || Boolean(onEdit);

  return (
    <section aria-labelledby="passport-details" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 id="passport-details" className="text-xs font-semibold uppercase text-muted-foreground">
          Passport details
        </h3>
        {onEdit && (
          <Button type="button" variant="ghost" size="sm" onClick={onEdit} className="h-7 gap-1.5 px-2 text-xs">
            <Pencil className="h-3 w-3" aria-hidden />
            Edit details
          </Button>
        )}
      </div>

      <div className="grid gap-3">
        {show(details.rates.length > 0) && (
          <Group title={details.currency ? `Rates · ${details.currency}` : "Rates"}>
            {details.rates.length > 0 ? (
              <dl className="grid grid-cols-2 gap-3">
                {details.rates.map((rate) => (
                  <div key={rate.label} className="min-w-0">
                    <dd className="passport-figure truncate text-3xl sm:text-4xl">{rate.figure}</dd>
                    <dt className="passport-label mt-2">{rate.label}</dt>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{rate.unit}</p>
                  </div>
                ))}
              </dl>
            ) : (
              <Missing>No rates yet. Add an hourly or project rate so clients can check budget fit.</Missing>
            )}
          </Group>
        )}

        {show(details.identity.length > 0) && (
          <Group title="Identity">
            {details.identity.length > 0 ? (
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {details.identity.map((field) => (
                  <div key={field.label} className="min-w-0">
                    <dt className="passport-label">{field.label}</dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-foreground">{field.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <Missing>Add your handle, role and location.</Missing>
            )}
          </Group>
        )}

        {show(details.links.length > 0) && (
          <Group title={details.links.length > 0 ? `Links · ${details.links.length}` : "Links"}>
            {details.links.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2" aria-label="Links">
                {details.links.map((link) => (
                  <li key={link.key} className="min-w-0">
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="group flex min-h-11 items-center justify-between gap-3 rounded-lg border border-foreground/20 px-3 py-2 transition-colors hover:border-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-foreground">{link.label}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{link.display}</span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-foreground/60 transition-colors group-hover:text-foreground" aria-hidden />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <Missing>No links yet. Add your website and platforms.</Missing>
            )}
          </Group>
        )}
      </div>
    </section>
  );
}

export default PassportDetails;
