import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import SubscribeClient from "./SubscribeClient";

export default async function SubscribePage() {
  const cookieStore = await cookies();
  const isUser = cookieStore.get("ima_auth")?.value === "1";
  if (!isUser) redirect("/?auth=user");

  const displayName = cookieStore.get("ima_user_display_name")?.value ?? "用户";
  return <SubscribeClient initialDisplayName={displayName} />;
}
