import { NextResponse } from "next/server";
import {
  API_BASE_URL,
  getSessionAccessToken,
} from "@/lib/backend";

export async function POST(request: Request) {
  const token = await getSessionAccessToken();
  if (!token) {
    return NextResponse.json(
      { code: 401001, message: "missing token" },
      { status: 401 }
    );
  }

  const bodyText = await request.text().catch(() => "");
  if (!bodyText) {
    return NextResponse.json({ code: 400100, message: "missing body" }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${API_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: bodyText,
      cache: "no-store",
    });

    const contentType = upstream.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      const text = await upstream.text().catch(() => "");
      return NextResponse.json(
        { code: 500001, message: text || "internal server error" },
        { status: upstream.status || 500 }
      );
    }

    const json = await upstream.json().catch(() => null);
    return NextResponse.json(json ?? { code: 500001, message: "internal server error" }, {
      status: upstream.status,
    });
  } catch {
    return NextResponse.json({ code: 500001, message: "internal server error" }, { status: 500 });
  }
}
