import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { answerConnectionRequest, readReceivedRequests, type ReceivedRequest } from "@/lib/connectionRequests";

const NONE: ReceivedRequest[] = [];

/** The connection requests waiting for the signed-in person, shared by the Connected tab's count and its list. */
export function useReceivedRequests() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["received-connection-requests", user?.id];
  const { data, isError, refetch } = useQuery({
    queryKey,
    enabled: !!user,
    // A request can also be answered on the person's Passport: always read again when the page opens.
    refetchOnMount: "always",
    queryFn: () => readReceivedRequests(user!.id),
  });

  /** False when nothing was recorded. Either way the list is read again, so it shows what is really waiting. */
  const answer = async (requesterId: string, accept: boolean): Promise<boolean> => {
    if (!user) return false;
    const recorded = await answerConnectionRequest(user.id, requesterId, accept);
    if (recorded) {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<ReceivedRequest[]>(queryKey, (list) => list?.filter((r) => r.userId !== requesterId));
    }
    void queryClient.invalidateQueries({ queryKey });
    return recorded;
  };

  return { requests: data ?? NONE, failed: isError, retry: refetch, answer };
}
