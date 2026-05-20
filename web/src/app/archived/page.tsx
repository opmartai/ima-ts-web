import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import ArchivedClient from "./ArchivedClient";

type Conversation = {
  id: string;
  title: string;
  status: "active" | "archived";
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

export default async function ArchivedPage() {
  const cookieStore = await cookies();
  const isUser = cookieStore.get("ima_auth")?.value === "1";
  if (!isUser) redirect("/?auth=user");

  const displayName = cookieStore.get("ima_user_display_name")?.value ?? "用户";

  const items: Conversation[] = [];
  return (
    <ArchivedClient
      initialDisplayName={displayName}
      initialItems={items}
      archiveSupported={false}
    />
  );
}
