import { NextResponse } from "next/server";
import {
  API_BASE_URL,
  ApiError,
  getSessionAccessToken,
} from "@/lib/backend";

export async function POST(request: Request) {
  const token = await getSessionAccessToken();
  if (!token) {
    return NextResponse.json({ code: 401001, message: "missing token" }, { status: 401 });
  }

  const bodyText = await request.text().catch(() => "");
  if (!bodyText) {
    return NextResponse.json({ code: 400100, message: "missing body" }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${API_BASE_URL}/chat/completions/stream`, {
      method: "POST",
      headers: {
        Accept: "text/event-stream, application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: bodyText,
      cache: "no-store",
    });

    const contentType = upstream.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const json = await upstream.json().catch(() => null);
      return NextResponse.json(json ?? { code: 500001, message: "request failed" }, {
        status: upstream.status,
      });
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    const message = (error as ApiError)?.message || "request failed";
    return NextResponse.json({ code: 500001, message }, { status: 500 });
  }
}
