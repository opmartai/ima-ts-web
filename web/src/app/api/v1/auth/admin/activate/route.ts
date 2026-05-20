import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type ActivateResponse = {
  message?: string;
  userId?: string;
  tenantId?: string;
  email?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { token?: string; newPassword?: string; name?: string }
      | null;
    const token = body?.token?.trim() ?? "";
    const newPassword = body?.newPassword ?? "";
    const name = body?.name?.trim() ?? "";

    if (!token || !newPassword) {
      return NextResponse.json(
        { code: 400100, message: "missing token or newPassword" },
        { status: 400 }
      );
    }

    const data = await apiFetch<ActivateResponse>("/auth/admin/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        newPassword,
        ...(name ? { name } : {}),
      }),
    });
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 200 });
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
