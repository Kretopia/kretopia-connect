import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { callStudioEndpoint, fetchDestination } from "@/lib/booking/bookingStudioApi";
import { readProof } from "@/lib/booking/claimFile";

const MAX_QRIS_BYTES = 1536 * 1024;
const QRIS_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Where clients send money: your own QRIS and/or bank account. Kretopia never holds the money; changing this writes a new version and emails you. */
export function StudioPayments({ ownerId }: { ownerId: string }) {
  const queryClient = useQueryClient();
  const dest = useQuery({ queryKey: ["booking-studio", "destination", ownerId], queryFn: () => fetchDestination(ownerId) });
  const preview = useQuery({
    queryKey: ["booking-studio", "qris", ownerId, dest.data?.id],
    queryFn: () => callStudioEndpoint<{ url: string | null }>({ action: "qris_preview" }),
    enabled: Boolean(dest.data?.qris_storage_path), staleTime: 4 * 60_000,
  });
  const [merchant, setMerchant] = useState("");
  const [bank, setBank] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dest.data === undefined) return;
    setMerchant(dest.data?.merchant_name ?? ""); setBank(dest.data?.bank_name ?? ""); setAccountName(dest.data?.account_name ?? ""); setAccountNumber(dest.data?.account_number ?? "");
  }, [dest.data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!merchant.trim()) throw new Error("Enter the name clients should see when they pay.");
      if (file) {
        if (!QRIS_TYPES.includes(file.type)) throw new Error("Attach your QRIS as a JPEG, PNG or WebP image.");
        if (file.size > MAX_QRIS_BYTES) throw new Error("That image is over 1.5 MB. Attach a smaller one.");
      }
      const anyBank = bank.trim() || accountName.trim() || accountNumber.trim();
      const hasQris = Boolean(file) || Boolean(dest.data?.qris_storage_path);
      if (!hasQris && !anyBank) throw new Error("Add your QRIS image or your bank details.");
      const qris = file ? await readProof(file) : undefined;
      await callStudioEndpoint({ action: "set_payment_destination", merchant_name: merchant.trim(), bank_name: bank.trim() || undefined, account_name: accountName.trim() || undefined, account_number: accountNumber.trim() || undefined, qris, keep_qris: !file && Boolean(dest.data?.qris_storage_path) });
    },
    onSuccess: () => { setError(null); setFile(null); toast.success("Payment details saved. We emailed you a confirmation."); void queryClient.invalidateQueries({ queryKey: ["booking-studio", "destination", ownerId] }); },
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  if (dest.isPending) return <KretopiaLoader label="Loading payment details" />;
  if (dest.isError) return <p role="alert" className="text-sm text-destructive">We couldn't load your payment details. <button type="button" className="underline" onClick={() => void dest.refetch()}>Try again</button></p>;

  return (
    <Card className="space-y-4 p-4">
      <div><h2 className="text-base font-semibold text-foreground">How clients pay you</h2>
        <p className="text-sm text-muted-foreground">Clients pay you directly, to your own QRIS or bank account. Kretopia doesn't hold or move the money; you check your own account and confirm each payment.</p></div>
      <p className="flex items-start gap-2 rounded-md bg-secondary p-3 text-sm text-foreground"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Changing these details sends you an email. Existing payment requests keep the details clients were shown.</p>
      <div className="space-y-1.5"><Label htmlFor="pay-merchant">Name clients see</Label><Input id="pay-merchant" className="h-11" maxLength={120} value={merchant} onChange={(e) => setMerchant(e.target.value)} /></div>
      <div className="space-y-2">
        <Label htmlFor="pay-qris">QRIS image</Label>
        {preview.data?.url && !file && <img src={preview.data.url} alt="Your current QRIS code" className="h-40 w-40 rounded-md bg-secondary object-contain p-2" />}
        <Input id="pay-qris" className="h-11" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <p className="text-xs text-muted-foreground">Your own merchant QRIS, up to 1.5 MB. We keep it private and rebuild it without hidden data.</p>
      </div>
      <fieldset className="space-y-3"><legend className="text-sm font-medium text-foreground">Bank account (optional if you add a QRIS)</legend>
        <div className="space-y-1.5"><Label htmlFor="pay-bank">Bank</Label><Input id="pay-bank" className="h-11" maxLength={80} value={bank} onChange={(e) => setBank(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="pay-name">Name on the account</Label><Input id="pay-name" className="h-11" maxLength={120} value={accountName} onChange={(e) => setAccountName(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="pay-number">Account number</Label><Input id="pay-number" className="h-11" inputMode="numeric" maxLength={40} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} /></div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" variant="hero" className="min-h-11" disabled={save.isPending} onClick={() => { setError(null); save.mutate(); }}>{save.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Saving…</> : "Save payment details"}</Button>
    </Card>
  );
}
