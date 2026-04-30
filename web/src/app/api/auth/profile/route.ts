import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  USER_AUTH_COOKIE,
  USER_DISPLAY_NAME_COOKIE,
} from "@/lib/backend";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const authed = cookieStore.get(USER_AUTH_COOKIE)?.value === "1";
  if (!authed) {
    return NextResponse.json(
      { code: 401001, message: "missing bearer token" },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => null)) as
    | { nickname?: string }
    | null;
  const nickname = body?.nickname?.trim() ?? "";
  if (!nickname) {
    return NextResponse.json(
      { code: 400103, message: "invalid input" },
      { status: 400 }
    );
  }

  cookieStore.set(USER_DISPLAY_NAME_COOKIE, nickname, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
  });

  return NextResponse.json({ code: 0, message: "ok", data: { ok: true } });
}

