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

function buildTaskBody(input: Record<string, unknown>) {
  const sessionId = typeof input.sessionId === "string" ? input.sessionId.trim() : "";
  const question = typeof input.question === "string" ? input.question.trim() : "";
  const knowledgeBaseIdsSource = Array.isArray(input.knowledgeBaseIds)
    ? input.knowledgeBaseIds
    : [];
  const knowledgeBaseIds = knowledgeBaseIdsSource
    .map((it) => (typeof it === "string" ? it.trim() : ""))
    .filter((it) => !!it);
  const llmModel = typeof input.llmModel === "string" ? input.llmModel.trim() : "";
  const queryRewrite = typeof input.queryRewrite === "boolean" ? input.queryRewrite : undefined;

  if (!sessionId || !question) return null;

  return {
    sessionId,
    question,
    knowledgeBaseIds: knowledgeBaseIds.length > 0 ? knowledgeBaseIds : undefined,
    llmModel: llmModel || undefined,
    queryRewrite,
  };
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

export async function POST(request: Request) {
  const token = await getSessionAccessToken();
  if (!token) {
    return errorResponse("missing token", 401, 401001);
  }

  const bodyText = await request.text().catch(() => "");
  if (!bodyText) {
    return errorResponse("missing body", 400, 400100);
  }

  try {
    const parsed = JSON.parse(bodyText) as Record<string, unknown>;
    const payload = buildTaskBody(parsed);
    if (!payload) {
      return errorResponse("missing sessionId or question", 400, 400100);
    }

    const tenantId = await resolveTenantIdForToken(token);
    const upstream = await fetch(`${API_BASE_URL}/chat/tasks`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(tenantId ? { "x-tenant-id": tenantId } : {}),
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: request.signal,
    });

    try {
      return await jsonResponseFromUpstream(upstream);
    } catch {
      return errorResponse("invalid upstream json response", 502, 502001);
    }
  } catch (error) {
    const messageRaw = (error as Error)?.message || "";
    if (messageRaw.includes("JSON")) {
      return errorResponse("invalid json body", 400, 400100);
    }
    return errorResponse(messageRaw || "request failed");
  }
}
