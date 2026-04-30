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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ memberID: string }> }
) {
  try {
    const { memberID } = await params;
    const id = memberID?.trim?.() ?? "";
    const body = (await request.json().catch(() => null)) as
      | { role?: "admin" | "member" | string }
      | null;
    const role = body?.role?.trim() ?? "";

    if (!id) {
      return NextResponse.json(
        { code: 400100, message: "missing memberID" },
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
      `/organizations/current/members/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        user: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      }
    );
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
