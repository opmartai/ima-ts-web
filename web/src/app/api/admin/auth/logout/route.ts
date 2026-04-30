import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  API_BASE_URL,
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_AUTH_COOKIE,
  ADMIN_REFRESH_TOKEN_COOKIE,
} from "@/lib/backend";

export async function POST() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_TOKEN_COOKIE)?.value ?? "";
  const refreshToken = cookieStore.get(ADMIN_REFRESH_TOKEN_COOKIE)?.value ?? "";

  if (accessToken && refreshToken) {
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
        cache: "no-store",
      });
    } catch {
      // ignore
    }
  }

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
  return NextResponse.json({ code: 0, message: "ok", data: { ok: true } });
}
