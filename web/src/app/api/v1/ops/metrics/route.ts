import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

export async function GET() {
  try {
    const data = await apiFetch<Record<string, unknown>>("/ops/metrics", {
      method: "GET",
      session: true,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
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
