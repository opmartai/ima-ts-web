import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/backend";
import HistoryClient from "./HistoryClient";

type Conversation = {
  id: string;
  title: string;
  status: "active" | "archived";
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

export default async function HistoryPage() {
  const cookieStore = await cookies();
  const isAdmin = cookieStore.get("ima_admin_auth")?.value === "1";
  const isUser = cookieStore.get("ima_auth")?.value === "1";
  if (!isUser && !isAdmin) redirect("/?auth=user");

  const displayName = cookieStore.get("ima_user_display_name")?.value ?? "用户";

  let items: Conversation[] = [];
  let archivedItems: Conversation[] = [];
  try {
    const [activeData, archivedData] = await Promise.all([
      apiFetch<{ items: Conversation[] }>("/conversations", {
        method: "GET",
        session: true,
      }),
      apiFetch<{ items: Conversation[] }>("/conversations?status=archived", {
        method: "GET",
        session: true,
      }),
    ]);
    items = Array.isArray(activeData.items) ? activeData.items : [];
    archivedItems = Array.isArray(archivedData.items) ? archivedData.items : [];
  } catch {
    items = [];
    archivedItems = [];
  }

  return (
    <HistoryClient
      initialDisplayName={displayName}
      initialIsAdmin={isAdmin}
      initialItems={items}
      initialArchivedItems={archivedItems}
    />
  );
}
