import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_AUTH_COOKIE, USER_AUTH_COOKIE, apiFetch } from "@/lib/backend";
import MeClient from "./MeClient";

type MeResponse = {
  user: {
    id: string;
    email: string;
    nickname: string;
    avatar_url?: string;
  };
  organization?: { id: string; name: string };
  member?: { role?: string };
};

export default async function MePage() {
  const cookieStore = await cookies();
  const isAdmin = cookieStore.get(ADMIN_AUTH_COOKIE)?.value === "1";
  const isUser = cookieStore.get(USER_AUTH_COOKIE)?.value === "1";
  if (!isUser && !isAdmin) redirect("/");

  const cookieDisplayName =
    cookieStore.get("ima_user_display_name")?.value ?? "";

  let me: MeResponse | null = null;
  try {
    const data = await apiFetch<MeResponse>("/auth/me", {
      method: "GET",
      ...(isAdmin ? { admin: true } : { user: true }),
    });
    me = data;
  } catch {
    redirect("/");
  }

  const initialNickname =
    (isAdmin ? "" : cookieDisplayName) ||
    me?.user?.nickname ||
    me?.user?.email ||
    (isAdmin ? "管理员" : "用户");

  return (
    <MeClient
      initialDisplayName={initialNickname}
      initialNickname={initialNickname}
      initialEmail={me.user.email}
      initialAvatarUrl={me.user.avatar_url ?? ""}
      isAdmin={isAdmin}
    />
  );
}
