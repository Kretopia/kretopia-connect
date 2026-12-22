import { trackCosignRequested } from "@/lib/productAnalytics";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { ShieldCheck, Mail, MessageCircle, Copy, Check, UserPlus } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { getShareUrl } from "@/lib/constants";
import { notifyCosignRequest } from "@/lib/cosignNotifications";
import { UnifiedSearchDropdown } from "@/components/search/UnifiedSearchDropdown";

interface Credit {
  id: string;
  project_name: string;
  role: string;
  year?: number;
}

interface CreditEndorsementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  credit: Credit;
  userId: string;
  requesterName?: string;
  /**
   * Reminder mode: a request for this credit is already waiting, so skip the
   * form and go straight to sharing the SAME link again (a second request to
   * the same person would be rejected as a duplicate).
   */
  reminder?: { link: string; name?: string | null } | null;
}

export function CreditEndorsementDialog({ open, onOpenChange, credit, userId, requesterName, reminder }: CreditEndorsementDialogProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('collaborator');
  const [searchQuery, setSearchQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [verifyLink, setVerifyLink] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open && reminder?.link) {
      setVerifyLink(reminder.link);
      setName(reminder.name || '');
    }
  }, [open, reminder?.link, reminder?.name]);

  const createLink = async (endorserId?: string, endorserEmail?: string, endorserName?: string) => {
    setSending(true);
    try {
      const { data, error } = await supabase.from('credit_endorsements').insert({
        credit_id: credit.id,
        requested_by: userId,
        endorser_id: endorserId || null,
        endorser_email: endorserEmail || null,
        endorser_name: endorserName || name || null,
        relationship: relationship || null,
        status: 'pending',
      }).select('token').single();

      if (error) {
        if (error.code === '23505') {
          toast.error('You already sent a request to this person');
        } else {
          throw error;
        }
        return;
      }
      void trackCosignRequested(userId, credit.id);

      const link = data?.token ? getShareUrl(`/credit-verify?token=${encodeURIComponent(data.token)}`) : '';

      if (endorserId && !endorserEmail) {
        // The DB only notifies on acceptance, so tell the member now, or "in their inbox" is untrue.
        // Both the in-app notification and the push open this exact request, not the member's profile.
        void notifyCosignRequest({
          endorserId,
          requesterId: userId,
          requesterName,
          projectName: credit.project_name,
          token: data?.token,
        });
        toast.success('Request sent!', { description: `${endorserName || 'They'} will see it in their notifications.` });
        onOpenChange(false);
        resetForm();
        return;
      }

      setVerifyLink(link);
      toast.success('Verify link ready — share it now');
    } catch (e: any) {
      console.error('Error creating verify link:', e);
      toast.error('Failed to create link');
    } finally {
      setSending(false);
    }
  };

  const resetForm = () => {
    setSearchQuery('');
    setEmail('');
    setName('');
    setRelationship('collaborator');
    setVerifyLink('');
    setCopied(false);
  };

  const buildMessage = () => {
    const who = requesterName || 'I';
    const target = name.trim() ? `Hey ${name.trim().split(' ')[0]}, ` : '';
    if (reminder) {
      return `${target}quick nudge: could you take 5 seconds to confirm we worked together on "${credit.project_name}" (${credit.role})? It's one tap and it really helps me.\n\n${verifyLink}\n\n(No account needed.)`;
    }
    return `${target}${who === 'I' ? 'I' : who} added you to my "${credit.project_name}" project on Kretopia (${credit.role}). Can you take 5 seconds to confirm we worked together?\n\n${verifyLink}\n\n(No account needed — one tap.)`;
  };

  const shareTargets = () => {
    if (!verifyLink) return null;
    const msg = buildMessage();
    const encoded = encodeURIComponent(msg);
    const emailSubject = encodeURIComponent(`Quick confirm: ${credit.project_name}`);
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-1.5">Send now</p>
          <p className="text-xs text-muted-foreground break-all leading-relaxed">{msg}</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            className="w-full bg-[#25D366] hover:bg-[#25D366]/90 text-white h-11"
            onClick={() => window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener')}
          >
            <MessageCircle className="h-4 w-4 mr-2" /> WhatsApp
          </Button>
          <Button
            variant="outline"
            className="w-full h-11"
            onClick={() => window.open(`mailto:${email || ''}?subject=${emailSubject}&body=${encoded}`, '_self')}
          >
            <Mail className="h-4 w-4 mr-2" /> Email
          </Button>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="w-full"
          onClick={() => {
            navigator.clipboard.writeText(msg);
            setCopied(true);
            toast.success('Copied — paste anywhere');
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="h-4 w-4 mr-2 text-primary" /> : <Copy className="h-4 w-4 mr-2" />}
          {copied ? 'Copied' : 'Copy message + link'}
        </Button>

        <button
          className="text-[11px] text-muted-foreground hover:text-primary w-full text-center underline transition-colors"
          onClick={resetForm}
        >
          {reminder ? 'Ask someone else instead' : 'Send to someone else'}
        </button>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) resetForm(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            {reminder ? 'Send a reminder' : 'Get this verified'}
          </DialogTitle>
          <DialogDescription>
            {reminder ? 'Your request is still waiting. Nudge them with the same link: ' : ''}One tap for them to confirm your <strong>{credit.role}</strong> on <strong>{credit.project_name}</strong>. No account required.
          </DialogDescription>
        </DialogHeader>

        {verifyLink ? (
          shareTargets()
        ) : (
          <div className="space-y-4">
            {/* Quick search — existing Kretopia users */}
            <div className="space-y-2">
              <Label className="text-xs">Search Kretopia users</Label>
              <UnifiedSearchDropdown
                variant="inline"
                usersOnly
                placeholder="Name or @username"
                value={searchQuery}
                onValueChange={setSearchQuery}
                disabled={sending}
                onSelect={(result) => createLink(result.id, undefined, result.title)}
              />
            </div>

            <div className="relative">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border/50" /></div>
              <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
                <span className="bg-background px-2 text-muted-foreground">Or send outside Kretopia</span>
              </div>
            </div>

            {/* Guest — share to anyone */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Their name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="h-9" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Email <span className="text-muted-foreground">(optional)</span></Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="them@..." className="h-9" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">How they know you</Label>
              <Select value={relationship} onValueChange={setRelationship}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="collaborator">Collaborator / Co-worker</SelectItem>
                  <SelectItem value="client">Client / Hired me</SelectItem>
                  <SelectItem value="supervisor">Supervisor / Director</SelectItem>
                  <SelectItem value="producer">Producer</SelectItem>
                  <SelectItem value="guest">Guest / Attendee</SelectItem>
                  <SelectItem value="vendor">Vendor / Contractor</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              className="w-full h-10"
              onClick={() => createLink(undefined, email || undefined, name)}
              disabled={sending || !name.trim()}
            >
              {sending ? <KretopiaSpinner className="h-4 w-4 mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
              Create verify link
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
