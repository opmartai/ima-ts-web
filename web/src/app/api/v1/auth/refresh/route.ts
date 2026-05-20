import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_AUTH_COOKIE,
  ADMIN_REFRESH_TOKEN_COOKIE,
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

type RefreshResponse = {
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  user?: Record<string, unknown>;
  organization?: Record<string, unknown>;
};

function clearAuthCookies(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  isAdminRefresh: boolean
) {
  cookieStore.set(isAdminRefresh ? ADMIN_ACCESS_TOKEN_COOKIE : USER_ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(isAdminRefresh ? ADMIN_REFRESH_TOKEN_COOKIE : USER_REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(isAdminRefresh ? ADMIN_AUTH_COOKIE : USER_AUTH_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
}

export async function POST(request: Request) {
  let isAdminRefresh = false;
  try {
    const cookieStore = await cookies();
    const body = (await request.json().catch(() => null)) as
      | { refreshToken?: string; admin?: boolean }
      | null;
    isAdminRefresh = body?.admin === true;

    const refreshTokenFromCookie =
      cookieStore.get(isAdminRefresh ? ADMIN_REFRESH_TOKEN_COOKIE : USER_REFRESH_TOKEN_COOKIE)?.value ??
      "";
    const refreshToken =
      typeof body?.refreshToken === "string" && body.refreshToken.trim()
        ? body.refreshToken.trim()
        : refreshTokenFromCookie;

    if (!refreshToken) {
      clearAuthCookies(cookieStore, isAdminRefresh);
      cookieStore.set(TENANT_ID_COOKIE, "", {
        httpOnly: false,
        sameSite: "lax",
        path: "/",
        expires: new Date(0),
      });
      return NextResponse.json({ code: 400100, message: "missing refreshToken" }, { status: 400 });
    }

    const data = await apiFetch<RefreshResponse>("/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    const tokenSet = readTokenSet(data);
    if (!tokenSet) {
      return NextResponse.json(
        { code: 502001, message: "refresh response missing token" },
        { status: 502 }
      );
    }

    cookieStore.set(
      isAdminRefresh ? ADMIN_ACCESS_TOKEN_COOKIE : USER_ACCESS_TOKEN_COOKIE,
      tokenSet.accessToken,
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      }
    );
    cookieStore.set(
      isAdminRefresh ? ADMIN_REFRESH_TOKEN_COOKIE : USER_REFRESH_TOKEN_COOKIE,
      tokenSet.refreshToken,
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      }
    );
    cookieStore.set(isAdminRefresh ? ADMIN_AUTH_COOKIE : USER_AUTH_COOKIE, "1", {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
    });

    const userRecord = data.user as Record<string, unknown> | null | undefined;
    const nickname =
      userRecord && typeof userRecord.nickname === "string" ? userRecord.nickname.trim() : "";
    const email =
      userRecord && typeof userRecord.email === "string" ? userRecord.email.trim() : "";
    const displayName = nickname || email;
    if (displayName) {
      cookieStore.set(USER_DISPLAY_NAME_COOKIE, displayName, {
        httpOnly: false,
        sameSite: "lax",
        path: "/",
      });
    }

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
      data: { expires_in: tokenSet.expiresIn },
    });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" || typeof apiError?.code === "string"
        ? apiError.code
        : 500001;
    const message = apiError?.message || "request failed";

    if (status === 400 || status === 401 || status === 403) {
      try {
        const cookieStore = await cookies();
        clearAuthCookies(cookieStore, isAdminRefresh);
      } catch {
        // ignore cookie clear failures
      }
    }

    return NextResponse.json({ code, message }, { status });
  }
}
