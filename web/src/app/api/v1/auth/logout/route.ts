import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_AUTH_COOKIE,
  ADMIN_REFRESH_TOKEN_COOKIE,
  API_BASE_URL,
  TENANT_ID_COOKIE,
  USER_ACCESS_TOKEN_COOKIE,
  USER_AUTH_COOKIE,
  USER_DISPLAY_NAME_COOKIE,
  USER_REFRESH_TOKEN_COOKIE,
  resolveTenantIdForToken,
} from "@/lib/backend";

export async function POST() {
  const cookieStore = await cookies();
  const userAccessToken = cookieStore.get(USER_ACCESS_TOKEN_COOKIE)?.value ?? "";
  const userRefreshToken = cookieStore.get(USER_REFRESH_TOKEN_COOKIE)?.value ?? "";
  const adminAccessToken = cookieStore.get(ADMIN_ACCESS_TOKEN_COOKIE)?.value ?? "";
  const adminRefreshToken = cookieStore.get(ADMIN_REFRESH_TOKEN_COOKIE)?.value ?? "";
  const accessToken = userAccessToken || adminAccessToken;
  const refreshToken = userRefreshToken || adminRefreshToken;

  if (accessToken && refreshToken) {
    try {
      const tenantId = await resolveTenantIdForToken(accessToken);
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          ...(tenantId ? { "x-tenant-id": tenantId } : {}),
        },
        body: JSON.stringify({ refreshToken }),
        cache: "no-store",
      });
    } catch {
      // ignore upstream logout errors; local session is still cleared
    }
  }

  cookieStore.set(USER_ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(USER_REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(USER_AUTH_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(ADMIN_ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(ADMIN_REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(ADMIN_AUTH_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(USER_DISPLAY_NAME_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
  cookieStore.set(TENANT_ID_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });

  return new Response(null, { status: 204 });
}
