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

type LoginResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: Record<string, unknown>;
  organization: Record<string, unknown>;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: string; password?: string }
      | null;
    const email = body?.email?.trim() ?? "";
    const password = body?.password ?? "";
    if (!email || !password) {
      return NextResponse.json(
        { code: 400100, message: "missing email or password" },
        { status: 400 }
      );
    }

    const data = await apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (
      !data ||
      typeof data.access_token !== "string" ||
      !data.access_token ||
      typeof data.refresh_token !== "string" ||
      !data.refresh_token
    ) {
      return NextResponse.json(
        { code: 502001, message: "login response missing token" },
        { status: 502 }
      );
    }

    const userRecord = data.user as Record<string, unknown> | null;
    const nickname =
      userRecord && typeof userRecord.nickname === "string"
        ? userRecord.nickname
        : "";
    const emailFromUser =
      userRecord && typeof userRecord.email === "string" ? userRecord.email : "";
    const displayName = nickname.trim() || emailFromUser.trim() || email;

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
    cookieStore.set(USER_DISPLAY_NAME_COOKIE, displayName, {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
    });

    return NextResponse.json({
      code: 0,
      message: "ok",
      data: {
        expires_in: data.expires_in,
        user: data.user,
        organization: data.organization,
      },
    });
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
