import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, isValid, parseISO } from "date-fns";
import { ShieldCheck } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { Button } from "@/components/ui/button";
import { fetchVerificationRequest, sendVerificationRequest, type VerificationRequest } from "@/lib/verificationRequest";

const day = (iso: string | null) => {
  const date = iso ? parseISO(iso) : null;
  return date && isValid(date) ? format(date, "d MMMM yyyy") : null;
};

function statusText(request: VerificationRequest): string {
  switch (request.state) {
    case "approved":
      return "An admin approved your identity.";
    case "requested": {
      const since = day(request.requestedAt);
      return `${since ? `Requested on ${since}` : "Requested"}. An admin will review it.`;
    }
    case "declined":
      return request.reason ? `Your request was not approved. Reason: ${request.reason}` : "Your request was not approved.";
    default:
      return "Ask an admin to review your identity. You do not need to send a document.";
  }
}

/** The owner's own request to have their identity reviewed. Asking grants nothing: an admin decides, and only that decision shows "Verified". */
export function PassportVerificationRequest({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const key = ["verification-request", userId];
  const { data: request, isPending, isError, isFetching, refetch } = useQuery({ queryKey: key, queryFn: fetchVerificationRequest });
  const send = useMutation({ mutationKey: key, mutationFn: sendVerificationRequest, onSuccess: (next) => queryClient.setQueryData(key, next) });
  // Two quick clicks send one request: the button is only drawn as disabled a moment after the first.
  const ask = () => { if (!queryClient.isMutating({ mutationKey: key })) send.mutate(); };
  const canAsk = request?.state === "none" || request?.state === "declined";

  return (
    <section aria-label="Identity verification" className="mx-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3 sm:mx-5">
      <ShieldCheck className="h-4 w-4 shrink-0 text-foreground" aria-hidden />
      <div className="min-w-0 flex-1 basis-48">
        <h4 className="text-xs font-semibold text-foreground">Identity verification</h4>
        <div role="status" className="break-words text-xs text-muted-foreground">
          {isPending ? <KretopiaSpinner className="h-4 w-4" /> : !request ? "Your verification status could not be loaded." : statusText(request)}
        </div>
        {send.isError && <p role="alert" className="text-xs text-destructive">Your request was not sent. Try again.</p>}
      </div>
      {isError && !request && (
        <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Try again</Button>
      )}
      {canAsk && (
        <Button size="sm" variant="outline" className="gap-1.5" disabled={send.isPending} onClick={ask}>
          {send.isPending && <KretopiaSpinner className="h-3.5 w-3.5" />}
          {request.state === "declined" ? "Request again" : "Request verification"}
        </Button>
      )}
    </section>
  );
}
