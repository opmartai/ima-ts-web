import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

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

type MembersResponse = { items: OrganizationMember[] };

export async function GET() {
  try {
    const data = await apiFetch<MembersResponse>("/organizations/current/members", {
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

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: string; role?: "admin" | "member" | string }
      | null;
    const email = body?.email?.trim() ?? "";
    const role = body?.role?.trim() || "member";

    if (!email) {
      return NextResponse.json(
        { code: 400100, message: "missing email" },
        { status: 400 }
      );
    }

    if (role !== "admin" && role !== "member") {
      return NextResponse.json(
        { code: 400100, message: "invalid role" },
        { status: 400 }
      );
    }

    const data = await apiFetch<OrganizationMember>(
      "/organizations/current/members",
      {
        method: "POST",
        user: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role }),
      }
    );
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 201 });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
