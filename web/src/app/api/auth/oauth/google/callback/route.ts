import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  ApiError,
  USER_ACCESS_TOKEN_COOKIE,
  USER_AUTH_COOKIE,
  USER_DISPLAY_NAME_COOKIE,
  USER_REFRESH_TOKEN_COOKIE,
  apiFetch,
} from "@/lib/backend";

type CallbackResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: unknown;
  organization: unknown;
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!code) {
    return NextResponse.redirect(new URL("/?auth=error", request.url));
  }

  try {
    const path = `/auth/oauth/google/callback?code=${encodeURIComponent(
      code
    )}${state ? `&state=${encodeURIComponent(state)}` : ""}`;

    const data = await apiFetch<CallbackResponse>(path, { method: "GET" });

    const cookieStore = await cookies();
    cookieStore.set(USER_ACCESS_TOKEN_COOKIE, data.access_token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(USER_REFRESH_TOKEN_COOKIE, data.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(USER_AUTH_COOKIE, "1", {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
    });

    const userRecord = data.user as Record<string, unknown> | null;
    const nickname =
      userRecord && typeof userRecord.nickname === "string"
        ? userRecord.nickname
        : "";
    const email =
      userRecord && typeof userRecord.email === "string" ? userRecord.email : "";
    const displayName = nickname.trim() || email.trim();
    if (displayName) {
      cookieStore.set(USER_DISPLAY_NAME_COOKIE, displayName, {
        httpOnly: false,
        sameSite: "lax",
        path: "/",
      });
    }

    return NextResponse.redirect(new URL("/", request.url));
  } catch (error) {
    const apiError = error as ApiError;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    return NextResponse.redirect(new URL(`/?auth=error&code=${code}`, request.url));
  }
}

