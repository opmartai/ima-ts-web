import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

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

type CurrentOrgResponse = {
  organization: Organization;
  member: OrganizationMember;
};

export async function GET() {
  try {
    const data = await apiFetch<CurrentOrgResponse>("/organizations/current", {
      method: "GET",
      user: true,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { name?: string; industry?: string; amazon_site?: string }
      | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { code: 400100, message: "invalid body" },
        { status: 400 }
      );
    }

    const data = await apiFetch<Organization>("/organizations/current", {
      method: "PATCH",
      user: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}

