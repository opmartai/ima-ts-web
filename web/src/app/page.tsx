import { cookies } from "next/headers";
import HomeClient from "./HomeClient";
import { apiFetch } from "@/lib/backend";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const auth = typeof params.auth === "string" ? params.auth : "";
  const conversationID =
    typeof params.conversationID === "string" ? params.conversationID : "";
  const cookieStore = await cookies();
  const isAdmin = cookieStore.get("ima_admin_auth")?.value === "1";
  const isUser = cookieStore.get("ima_auth")?.value === "1";
  const cookieDisplayName = cookieStore.get("ima_user_display_name")?.value ?? "";
  let userName = cookieDisplayName;

  if (isUser && !userName) {
    try {
      const data = await apiFetch<{
        user?: { nickname?: string; email?: string };
      }>("/auth/me", { method: "GET", user: true });
      const nickname = data.user?.nickname?.trim() ?? "";
      const email = data.user?.email?.trim() ?? "";
      userName = nickname || email;
    } catch {
      userName = "";
    }
  }

  return (
    <HomeClient
      initialAuthParam={auth}
      initialIsAdmin={isAdmin}
      initialIsUser={isUser}
      initialUserName={userName}
      initialConversationId={conversationID}
    />
  );
}
