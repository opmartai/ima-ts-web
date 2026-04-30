import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type MeResponse = {
  user: unknown;
  organization: unknown;
  member: unknown;
};

export async function GET() {
  try {
    const data = await apiFetch<MeResponse>("/auth/me", {
      method: "GET",
      user: true,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status =
      typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}

