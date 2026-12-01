import { useNavigate } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { KretoScene } from "@/components/brand/KretoScene";

interface InterestSentModalProps {
  /** The person the interest was sent to; null closes the modal. */
  profile: { user_id: string; full_name: string; avatar_url?: string | null; role?: string | null } | null;
  onClose: () => void;
}

/**
 * Shown once the server has saved a Connect (an interest is pending until they answer). It says who and what happens next, and offers the
 * two honest next moves. A mutual match has its own modal (MatchModal); this one never claims a connection that does not exist yet.
 */
export function InterestSentModal({ profile, onClose }: InterestSentModalProps) {
  const navigate = useNavigate();
  const first = profile?.full_name?.split(" ")[0] ?? "them";
  return (
    <Dialog open={!!profile} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm overflow-hidden border-border p-0">
        <div className="relative h-28">
          <KretoScene scene="match" size="thumb" className="h-full w-full" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent" />
        </div>
        <div className="space-y-4 px-5 pb-5 text-center">
          <div className="-mt-10 flex justify-center">
            <Avatar className="h-16 w-16 border-2 border-card">
              <AvatarImage src={profile?.avatar_url ?? undefined} alt="" />
              <AvatarFallback>{profile?.full_name?.charAt(0) ?? "?"}</AvatarFallback>
            </Avatar>
          </div>
          <div>
            <DialogTitle className="flex items-center justify-center gap-2 text-lg font-black">
              <Check className="h-4 w-4 text-[hsl(var(--energy))]" aria-hidden />Interest sent to {profile?.full_name}
            </DialogTitle>
            <DialogDescription className="mt-1.5 text-sm leading-relaxed">
              It is saved. If {first} connects too, the connection appears in Connected and messaging opens. They are not shown to you again.
            </DialogDescription>
          </div>
          <div className="grid gap-2">
            <Button variant="hero" className="min-h-11" onClick={onClose}>Keep discovering</Button>
            <Button variant="outline" className="min-h-11 gap-1.5" onClick={() => { const id = profile?.user_id; onClose(); if (id) navigate(`/profile/${id}`); }}>
              View {first}'s profile<ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default InterestSentModal;
