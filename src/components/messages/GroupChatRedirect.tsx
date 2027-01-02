import { Navigate, useParams } from "react-router-dom";
import { ROUTES, routePath } from "@/lib/routes";

/** /messages/:groupId was written into event notifications before the page could open a group: those rows still lead to the chat. */
export const GroupChatRedirect = () => {
  const { groupId } = useParams<{ groupId: string }>();
  return <Navigate to={groupId ? routePath.groupChat(groupId) : ROUTES.messages} replace />;
};
