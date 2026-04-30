import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import OrganizationClient from "./OrganizationClient";
import { apiFetch } from "@/lib/backend";

type Organization = {
  id: string;
  owner_user_id: string;
  name: string;
  industry: string | null;
  amazon_site: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

type OrganizationMember = {
  id: string;
  organization_id: string;
  user_id: string;
  role: "owner" | "admin" | "member";
  status: string;
  joined_at: string;
  created_at: string;
  updated_at: string;
};

export default async function OrganizationPage() {
  const cookieStore = await cookies();
  const isUser = cookieStore.get("ima_auth")?.value === "1";
  if (!isUser) redirect("/?auth=user");
  const displayName = cookieStore.get("ima_user_display_name")?.value ?? "用户";

  const current = await apiFetch<{ organization: Organization; member: OrganizationMember }>(
    "/organizations/current",
    { method: "GET", user: true }
  );
  const members = await apiFetch<{ items: OrganizationMember[] }>(
    "/organizations/current/members",
    { method: "GET", user: true }
  );

  return (
    <OrganizationClient
      initialDisplayName={displayName}
      initialOrganization={current.organization}
      initialSelfMember={current.member}
      initialMembers={members.items ?? []}
    />
  );
}
