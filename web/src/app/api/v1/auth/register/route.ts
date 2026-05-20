import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  ApiError,
  TENANT_ID_COOKIE,
  USER_ACCESS_TOKEN_COOKIE,
  USER_AUTH_COOKIE,
  USER_DISPLAY_NAME_COOKIE,
  USER_REFRESH_TOKEN_COOKIE,
  apiFetch,
  pickTenantIdFromAuthPayload,
  readTokenSet,
} from "@/lib/backend";

type RegisterResponse = {
  user_id?: string;
  userId?: string;
  organization_id?: string;
  organizationId?: string;
  tokens?: { access_token?: string; refresh_token?: string; expires_in?: number };
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds?: number;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: string; password?: string; name?: string }
      | null;
    const email = body?.email?.trim() ?? "";
    const password = body?.password ?? "";
    const name = body?.name?.trim() ?? "";
    if (!email || !password || !name) {
      return NextResponse.json(
        { code: 400100, message: "missing email or password or name" },
        { status: 400 }
      );
    }

    const data = await apiFetch<RegisterResponse>("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        name,
      }),
    });

    const tokenSet = readTokenSet(data);
    if (!tokenSet) {
      return NextResponse.json(
        { code: 502001, message: "register response missing token" },
        { status: 502 }
      );
    }

    const displayName = name || email;
    const cookieStore = await cookies();
    cookieStore.set(USER_ACCESS_TOKEN_COOKIE, tokenSet.accessToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    cookieStore.set(USER_REFRESH_TOKEN_COOKIE, tokenSet.refreshToken, {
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
    const tenantId = pickTenantIdFromAuthPayload(data);
    if (tenantId) {
      cookieStore.set(TENANT_ID_COOKIE, tenantId, {
        httpOnly: false,
        sameSite: "lax",
        path: "/",
      });
    }

    const userID =
      (typeof data.user_id === "string" && data.user_id) ||
      (typeof data.userId === "string" && data.userId) ||
      "";
    const organizationID =
      (typeof data.organization_id === "string" && data.organization_id) ||
      (typeof data.organizationId === "string" && data.organizationId) ||
      "";

    return NextResponse.json(
      {
        code: 0,
        message: "ok",
        data: {
          user_id: userID,
          organization_id: organizationID,
          expires_in: tokenSet.expiresIn,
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
