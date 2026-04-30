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

type RegisterResponse = {
  user_id: string;
  organization_id: string;
  tokens: { access_token: string; refresh_token: string; expires_in: number };
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: string; password?: string; nickname?: string }
      | null;
    const email = body?.email?.trim() ?? "";
    const password = body?.password ?? "";
    const nickname = body?.nickname?.trim() ?? "";
    if (!email || !password) {
      return NextResponse.json(
        { code: 400100, message: "missing email or password" },
        { status: 400 }
      );
    }

    const data = await apiFetch<RegisterResponse>("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, nickname: nickname || undefined }),
    });

    const displayName = nickname || email;
    const cookieStore = await cookies();
    cookieStore.set(USER_ACCESS_TOKEN_COOKIE, data.tokens.access_token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(USER_REFRESH_TOKEN_COOKIE, data.tokens.refresh_token, {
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

    return NextResponse.json(
      {
        code: 0,
        message: "ok",
        data: {
          user_id: data.user_id,
          organization_id: data.organization_id,
          expires_in: data.tokens.expires_in,
        },
      },
      { status: 201 }
    );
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
