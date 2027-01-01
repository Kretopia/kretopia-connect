import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { acceptMessageRequest, declineMessageRequest, readMessageRequests, type MessageRequest } from "@/lib/messageRequests";

const NONE: MessageRequest[] = [];

/** The messages waiting for the signed-in person's answer, shared by the Requests tab's count and its list. */
export function useMessageRequests() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["message-requests", user?.id];
  const { data, isError, isPending, refetch } = useQuery({
    queryKey,
    enabled: !!user,
    refetchOnMount: "always",
    queryFn: () => readMessageRequests(user!.id),
  });

  /** False when nothing was recorded. Either way the list is read again, so it shows what is really waiting. */
  const answer = async (request: MessageRequest, accept: boolean): Promise<boolean> => {
    if (!user) return false;
    const recorded = await (accept ? acceptMessageRequest(user.id, request.senderId) : declineMessageRequest(user.id, request)).catch((e) => {
      console.error("[message requests] no answer recorded:", e);
      return false;
    });
    if (recorded) {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<MessageRequest[]>(queryKey, (list) => list?.filter((r) => r.senderId !== request.senderId));
    }
    void queryClient.invalidateQueries({ queryKey });
    return recorded;
  };

  return { requests: data ?? NONE, loading: isPending, failed: isError, retry: refetch, answer };
}
