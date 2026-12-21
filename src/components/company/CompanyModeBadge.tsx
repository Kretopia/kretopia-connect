import { Building2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/** What the badge says: the company the person is acting as, by name when the account has one. */
export function actingCompanyLabel(companyName: string | null | undefined): string {
  const name = (companyName ?? "").trim();
  return name ? `Company: ${name}` : "Company mode";
}

/**
 * The account-mode signal in navigation. It names the company, because "Company mode" alone does not tell a person who works with more
 * than one business which one their next action will be made as. The key holds the user id, so one person's company name is never shown
 * to the next person who signs in on the same device.
 */
export function CompanyModeBadge({ className }: { className?: string }) {
  const { user } = useAuth();
  const { data: companyName } = useQuery({
    queryKey: ["acting-company-name", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("profiles").select("company_name").eq("user_id", user!.id).abortSignal(signal).maybeSingle();
      if (error) throw error;
      return (data?.company_name as string | null) ?? null;
    },
  });
  const label = actingCompanyLabel(companyName);
  return (
    <Badge variant="outline" title={label} className={cn("max-w-[14rem] gap-1.5 border-primary/30 bg-primary/5 text-foreground", className)}>
      <Building2 aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="truncate">{label}</span>
    </Badge>
  );
}
