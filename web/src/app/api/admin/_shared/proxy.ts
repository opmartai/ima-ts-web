import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

export function adminErrorResponse(error: unknown) {
  const apiError = error as ApiError;
  const status = typeof apiError?.status === "number" ? apiError.status : 500;
  const code = typeof apiError?.code === "number" ? apiError.code : 500001;
  const message = apiError?.message || "request failed";
  return NextResponse.json({ code, message }, { status });
}

export async function adminGet<T>(path: string) {
  try {
    const data = await apiFetch<T>(path, { method: "GET", admin: true });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function adminJson<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  request?: Request
) {
  try {
    const body = request ? await request.text() : "";
    const headers = new Headers();
    if (body) headers.set("Content-Type", "application/json");

    const data = await apiFetch<T>(path, {
      method,
      admin: true,
      headers,
      body: body || undefined,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
