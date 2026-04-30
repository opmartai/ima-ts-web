import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminClient from "./AdminClient";

export default async function AdminPage() {
  const cookieStore = await cookies();
  const authed =
    cookieStore.get("ima_admin_access_token")?.value?.length ||
      cookieStore.get("ima_admin_auth")?.value === "1";
  if (!authed) redirect("/?auth=admin");

  return <AdminClient />;
}
