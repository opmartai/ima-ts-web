import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  API_BASE_URL,
  USER_ACCESS_TOKEN_COOKIE,
  USER_AUTH_COOKIE,
  USER_DISPLAY_NAME_COOKIE,
  USER_REFRESH_TOKEN_COOKIE,
} from "@/lib/backend";

export async function POST() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(USER_ACCESS_TOKEN_COOKIE)?.value ?? "";
  const refreshToken = cookieStore.get(USER_REFRESH_TOKEN_COOKIE)?.value ?? "";

  let loggedOut = true;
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
      loggedOut = false;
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
  cookieStore.set(USER_DISPLAY_NAME_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });

  return NextResponse.json({
    code: 0,
    message: "ok",
    data: { logged_out: loggedOut },
  });
}
