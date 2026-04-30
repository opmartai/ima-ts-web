import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_AUTH_COOKIE,
  ADMIN_REFRESH_TOKEN_COOKIE,
  apiFetch,
  ApiError,
} from "@/lib/backend";

type LoginResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: Record<string, unknown>;
  organization: Record<string, unknown>;
  member: Record<string, unknown>;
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

    const data = await apiFetch<LoginResponse>("/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      admin: false,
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

    const cookieStore = await cookies();
    cookieStore.set(ADMIN_ACCESS_TOKEN_COOKIE, data.access_token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(ADMIN_REFRESH_TOKEN_COOKIE, data.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(ADMIN_AUTH_COOKIE, "1", {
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
        member: data.member,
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
