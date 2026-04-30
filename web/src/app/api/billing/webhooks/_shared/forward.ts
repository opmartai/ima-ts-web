import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/backend";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function buildForwardHeaders(request: Request) {
  const headers = new Headers();

  for (const [key, value] of request.headers.entries()) {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  }

  headers.set("Accept", "application/json");
  return headers;
}

export async function forwardBillingWebhook(request: Request, path: string) {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: buildForwardHeaders(request),
      body: await request.arrayBuffer(),
      cache: "no-store",
    });

    const headers = new Headers();
    const contentType = response.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);

    const body = await response.text();
    return new NextResponse(body || null, { status: response.status, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    return NextResponse.json(
      { code: 500001, message },
      { status: 500 }
    );
  }
}
