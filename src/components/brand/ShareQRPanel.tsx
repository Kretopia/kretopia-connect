import { useEffect, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KretopiaQRCode } from "@/components/brand/KretopiaQRCode";
import { useToast } from "@/hooks/use-toast";
import { publicUrl } from "@/lib/publicLink";

/**
 * The Passport QR card, made reusable: the same Kretopia-branded code on the same paper tile, with the same three actions (share, copy,
 * download). A surface gives it the public link, what the code opens, and a file name. The link must be an absolute https public URL
 * (a code carries a link, never a bare id); anything else shows nothing to scan and disables the actions.
 */
export function ShareQRPanel({ url, caption, ariaLabel, fileName, shareTitle, size = 224 }: {
  url: string;
  caption: string;
  ariaLabel: string;
  fileName: string;
  shareTitle: string;
  size?: number;
}) {
  const { toast } = useToast();
  const link = publicUrl(url);
  const [qrBlob, setQrBlob] = useState<Blob | null>(null);
  useEffect(() => { setQrBlob(null); }, [link]);

  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); toast({ title: "Link copied" }); }
    catch { toast({ title: "Couldn't copy link", variant: "destructive" }); }
  };
  const share = async () => {
    if (!link) return;
    if (navigator.share) {
      try { await navigator.share({ title: shareTitle, url: link }); } catch { /* the person closed the share sheet: not an error */ }
    } else await copy();
  };
  const download = () => {
    if (!qrBlob) return;
    const href = URL.createObjectURL(qrBlob);
    const a = document.createElement("a");
    a.href = href;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(href);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div role="img" aria-label={ariaLabel} className="rounded-md border border-energy/30 bg-[hsl(var(--qr-paper))] p-3 shadow-md">
        <KretopiaQRCode data={url} size={size} className="overflow-hidden rounded-sm" onReady={setQrBlob} />
      </div>
      <p className="text-center text-sm text-muted-foreground">{caption}</p>
      <div className="flex w-full gap-2 border-t border-border pt-4">
        <Button onClick={share} disabled={!link} className="min-w-0 flex-1 gap-2" aria-label="Share link"><Share2 className="h-4 w-4" />Share</Button>
        <Button onClick={copy} disabled={!link} variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="Copy link" title="Copy link"><Copy className="h-4 w-4" /></Button>
        <Button onClick={download} disabled={!qrBlob} variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="Download QR code as PNG" title="Download QR code as PNG"><Download className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}
