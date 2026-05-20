import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type GrantRoleParams = {
  params: Promise<{ id: string }>;
};

const ALLOWED_ROLES = new Set(["User", "Admin", "Expert", "Ops"]);

export async function POST(request: Request, { params }: GrantRoleParams) {
  try {
    const { id } = await params;
    const userId = decodeURIComponent(id || "").trim();
    const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
    const role = typeof body?.role === "string" ? body.role.trim() : "";

    if (!userId || !ALLOWED_ROLES.has(role)) {
      return NextResponse.json(
        { code: 400100, message: "missing user id or invalid role" },
        { status: 400 }
      );
    }

    await apiFetch<void>(`/admin/users/${encodeURIComponent(userId)}/roles`, {
      method: "POST",
      admin: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });

    return new Response(null, { status: 204 });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" || typeof apiError?.code === "string"
        ? apiError.code
        : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
