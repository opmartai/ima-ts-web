import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  ApiError,
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_AUTH_COOKIE,
  ADMIN_REFRESH_TOKEN_COOKIE,
  TENANT_ID_COOKIE,
  USER_ACCESS_TOKEN_COOKIE,
  USER_AUTH_COOKIE,
  USER_DISPLAY_NAME_COOKIE,
  USER_REFRESH_TOKEN_COOKIE,
  apiFetch,
  pickTenantIdFromAuthPayload,
  readTokenSet,
} from "@/lib/backend";

type LoginResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  user: Record<string, unknown>;
  organization: Record<string, unknown>;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: string; password?: string; admin?: boolean }
      | null;
    const email = body?.email?.trim() ?? "";
    const password = body?.password ?? "";
    const isAdminLogin = body?.admin === true;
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

    const tokenSet = readTokenSet(data);
    if (!tokenSet) {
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
    cookieStore.set(isAdminLogin ? ADMIN_ACCESS_TOKEN_COOKIE : USER_ACCESS_TOKEN_COOKIE, tokenSet.accessToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(isAdminLogin ? ADMIN_REFRESH_TOKEN_COOKIE : USER_REFRESH_TOKEN_COOKIE, tokenSet.refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(isAdminLogin ? ADMIN_AUTH_COOKIE : USER_AUTH_COOKIE, "1", {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(USER_DISPLAY_NAME_COOKIE, displayName, {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
    });
    const tenantId = pickTenantIdFromAuthPayload(data);
    if (tenantId) {
      cookieStore.set(TENANT_ID_COOKIE, tenantId, {
        httpOnly: false,
        sameSite: "lax",
        path: "/",
      });
    }

    return NextResponse.json({
      code: 0,
      message: "ok",
      data: {
        expires_in: tokenSet.expiresIn,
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
