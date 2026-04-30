import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type OAuthUrlResponse = { state: string; auth_url: string };

export async function GET() {
  try {
    const data = await apiFetch<OAuthUrlResponse>("/auth/oauth/google", {
      method: "GET",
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

