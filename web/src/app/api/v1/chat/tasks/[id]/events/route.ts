import { NextResponse } from "next/server";
import {
  API_BASE_URL,
  getSessionAccessToken,
  resolveTenantIdForToken,
} from "@/lib/backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status = 500, code: number | string = 500001) {
  return NextResponse.json({ code, message }, { status });
}

function readLastEventId(request: Request) {
  const url = new URL(request.url);
  return (
    request.headers.get("last-event-id") ||
    request.headers.get("Last-Event-ID") ||
    url.searchParams.get("lastEventId") ||
    url.searchParams.get("last_event_id") ||
    ""
  ).trim();
}

export async function GET(
  request: Request,
  { params }: { params: Promise<Record<string, string>> }
) {
  const paramsValue = await params;
  const id = (paramsValue.id ?? "").trim();
  if (!id) {
    return errorResponse("missing task id", 400, 400100);
  }

  const token = await getSessionAccessToken();
  if (!token) {
    return errorResponse("missing token", 401, 401001);
  }

  try {
    const tenantId = await resolveTenantIdForToken(token);
    const lastEventId = readLastEventId(request);
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
      Authorization: `Bearer ${token}`,
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
      ...(lastEventId ? { "Last-Event-ID": lastEventId } : {}),
    };

    const upstream = await fetch(
      `${API_BASE_URL}/chat/tasks/${encodeURIComponent(id)}/events`,
      {
        method: "GET",
        headers,
        cache: "no-store",
        signal: request.signal,
      }
    );
    const contentType = upstream.headers.get("content-type") ?? "";

    if (!upstream.ok || !contentType.includes("text/event-stream")) {
      const text = await upstream.text().catch(() => "");
      if (contentType.includes("application/json")) {
        try {
          const json = text ? ((JSON.parse(text) as unknown) ?? null) : null;
          return NextResponse.json(json ?? { code: upstream.status, message: "request failed" }, {
            status: upstream.status,
          });
        } catch {
          return errorResponse("invalid upstream json response", 502, 502001);
        }
      }

      return errorResponse(
        text || upstream.statusText || "request failed",
        upstream.status || 500,
        upstream.status || 500001
      );
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    const message = (error as Error)?.message || "request failed";
    return errorResponse(message);
  }
}
