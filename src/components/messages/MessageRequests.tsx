import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Check, Clock, Inbox, X } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusAvatar } from "@/components/ui/status-avatar";
import { useMessageRequests } from "@/hooks/useMessageRequests";
import { useToast } from "@/hooks/use-toast";
import type { MessageRequest } from "@/lib/messageRequests";

interface MessageRequestsProps {
  onAccept: (senderId: string) => void;
  onSelectConversation: (userId: string) => void;
}

/** Messages from people the viewer is not connected with. Nothing is announced before it is recorded. */
export const MessageRequests = ({ onAccept, onSelectConversation }: MessageRequestsProps) => {
  const { toast } = useToast();
  const { requests, loading, failed, retry, answer } = useMessageRequests();
  const [answering, setAnswering] = useState<ReadonlySet<string>>(new Set());

  const respond = async (request: MessageRequest, accept: boolean) => {
    setAnswering((ids) => new Set(ids).add(request.senderId));
    const recorded = await answer(request, accept);
    setAnswering((ids) => { const next = new Set(ids); next.delete(request.senderId); return next; });
    if (!recorded) {
      toast({ title: "Error", description: accept ? "Failed to accept message" : "Failed to decline request", variant: "destructive" });
      return;
    }
    if (!accept) {
      toast({ title: "Request declined", description: "The sender won't be notified" });
      return;
    }
    toast({ title: "Message accepted", description: "Conversation moved to your inbox" });
    onAccept(request.senderId);
    onSelectConversation(request.senderId);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <KretopiaSpinner className="h-6 w-6" />
      </div>
    );
  }

  if (failed && requests.length === 0) {
    return (
      <div className="space-y-3 px-4 py-8 text-center" role="alert">
        <p className="text-sm text-destructive">Your message requests could not be loaded.</p>
        <Button type="button" variant="outline" onClick={() => void retry()} className="min-h-11">Try again</Button>
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <Inbox className="h-12 w-12 mx-auto mb-3 opacity-50" />
        <p className="font-medium">No message requests</p>
        <p className="text-sm">When someone new messages you, it'll appear here</p>
      </div>
    );
  }

  return (
    <ul className="space-y-3 p-3">
      {requests.map((request) => {
        const busy = answering.has(request.senderId);
        return (
          <li key={request.senderId}>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <StatusAvatar src={request.avatarUrl ?? undefined} fallback={request.name.charAt(0)} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="max-w-full truncate font-semibold">{request.name}</span>
                      {request.role && <Badge variant="secondary" className="max-w-full text-xs"><span className="truncate">{request.role}</span></Badge>}
                    </div>
                    <p className="mb-2 line-clamp-2 break-words text-sm text-muted-foreground">{request.content}</p>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" aria-hidden />
                      {formatDistanceToNow(new Date(request.sentAt), { addSuffix: true })}
                    </span>
                  </div>
                </div>
                <div role="group" aria-label={`Answer ${request.name}'s message request`} className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="gradient" disabled={busy} onClick={() => void respond(request, true)} className="min-h-11 gap-1.5"><Check className="h-4 w-4 shrink-0" />Accept</Button>
                  <Button variant="outline" disabled={busy} onClick={() => void respond(request, false)} className="min-h-11 gap-1.5"><X className="h-4 w-4 shrink-0" />Decline</Button>
                </div>
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
};
