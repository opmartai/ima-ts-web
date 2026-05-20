import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type RawKB = Record<string, unknown>;

function normalizeKB(item: RawKB) {
  const id = typeof item.id === "string" ? item.id : "";
  if (!id) return null;
  const visibility =
    (typeof item.visibility === "string" && item.visibility) ||
    (typeof item.scope === "string" && item.scope) ||
    "private";
  return {
    id,
    organization_id:
      (typeof item.organization_id === "string" && item.organization_id) ||
      (typeof item.tenantId === "string" && item.tenantId) ||
      "",
    name: (typeof item.name === "string" && item.name) || "未命名知识库",
    description: (typeof item.description === "string" && item.description) || "",
    visibility,
    scope: visibility === "private" ? "private" : "public",
    status: (typeof item.status === "string" && item.status) || "",
    version:
      (typeof item.version === "number" && item.version) ||
      (typeof item.version === "string" ? Number(item.version) || 0 : 0),
    created_at:
      (typeof item.created_at === "string" && item.created_at) ||
      (typeof item.createdAt === "string" && item.createdAt) ||
      "",
    updated_at:
      (typeof item.updated_at === "string" && item.updated_at) ||
      (typeof item.updatedAt === "string" && item.updatedAt) ||
      "",
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const kbID = id?.trim?.() ?? "";
    if (!kbID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }
    const raw = await apiFetch<RawKB>(`/knowledge-bases/${encodeURIComponent(kbID)}`, {
      method: "GET",
      session: true,
    });
    const data = normalizeKB(raw);
    if (!data) {
      return NextResponse.json({ code: 404001, message: "knowledge base not found" }, { status: 404 });
    }
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" || typeof apiError?.code === "string"
        ? apiError.code
        : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const kbID = id?.trim?.() ?? "";
    if (!kbID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as
      | {
          name?: string;
          visibility?: "private" | "tenant_public" | string;
          scope?: "private" | "public" | string;
          description?: string;
          defaultChunkStrategy?: string;
          defaultChunkConfig?: unknown;
        }
      | null;

    const payload: Record<string, unknown> = {};
    if (typeof body?.name === "string" && body.name.trim()) payload.name = body.name.trim();
    if (typeof body?.description === "string") payload.description = body.description.trim();
    if (typeof body?.defaultChunkStrategy === "string" && body.defaultChunkStrategy.trim()) {
      payload.defaultChunkStrategy = body.defaultChunkStrategy.trim();
    }
    if (body && "defaultChunkConfig" in body) payload.defaultChunkConfig = body.defaultChunkConfig;

    const explicitVisibility = body?.visibility?.trim?.() ?? "";
    const scope = body?.scope?.trim?.() ?? "";
    const visibility =
      explicitVisibility ||
      (scope === "public" ? "tenant_public" : scope === "private" ? "private" : "");
    if (visibility) payload.visibility = visibility;

    const raw = await apiFetch<RawKB>(`/knowledge-bases/${encodeURIComponent(kbID)}`, {
      method: "PATCH",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = normalizeKB(raw);
    if (!data) {
      return NextResponse.json(
        { code: 502001, message: "update knowledge base response missing id" },
        { status: 502 }
      );
    }
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" || typeof apiError?.code === "string"
        ? apiError.code
        : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const kbID = id?.trim?.() ?? "";
    if (!kbID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }
    await apiFetch(`/knowledge-bases/${encodeURIComponent(kbID)}`, {
      method: "DELETE",
      session: true,
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" || typeof apiError?.code === "string"
        ? apiError.code
        : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
