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

async function jsonResponseFromUpstream(response: Response) {
  const text = await response.text().catch(() => "");
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const json = text ? ((JSON.parse(text) as unknown) ?? null) : null;
    return NextResponse.json(json ?? { code: response.status, message: "request failed" }, {
      status: response.status,
    });
  }

  if (!response.ok) {
    return errorResponse(
      text || response.statusText || "request failed",
      response.status || 500,
      response.status || 500001
    );
  }

  return NextResponse.json(
    { code: 0, message: "ok", data: text ? { raw: text } : null },
    { status: response.status }
  );
}

export async function POST(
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
    const upstream = await fetch(
      `${API_BASE_URL}/chat/tasks/${encodeURIComponent(id)}/cancel`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          ...(tenantId ? { "x-tenant-id": tenantId } : {}),
        },
        cache: "no-store",
        signal: request.signal,
      }
    );

    try {
      return await jsonResponseFromUpstream(upstream);
    } catch {
      return errorResponse("invalid upstream json response", 502, 502001);
    }
  } catch (error) {
    const message = (error as Error)?.message || "request failed";
    return errorResponse(message);
  }
}
