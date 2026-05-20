import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_AUTH_COOKIE, USER_AUTH_COOKIE } from "@/lib/backend";
import MeClient from "./MeClient";

export default async function MePage() {
  const cookieStore = await cookies();
  const isAdmin = cookieStore.get(ADMIN_AUTH_COOKIE)?.value === "1";
  const isUser = cookieStore.get(USER_AUTH_COOKIE)?.value === "1";
  if (!isUser && !isAdmin) redirect("/");

  const cookieDisplayName =
    cookieStore.get("ima_user_display_name")?.value ?? "";

  const initialNickname =
    cookieDisplayName ||
    (isAdmin ? "管理员" : "用户");

  return (
    <MeClient
      initialDisplayName={initialNickname}
      initialNickname={initialNickname}
      initialEmail=""
      initialAvatarUrl=""
      isAdmin={isAdmin}
    />
  );
}
