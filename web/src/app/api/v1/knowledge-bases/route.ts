import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type RawKB = Record<string, unknown>;

type KnowledgeBase = {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  visibility: string;
  scope: "private" | "public";
  status: string;
  version: number;
  created_at: string;
  updated_at: string;
};

function visibilityPriority(visibility: string) {
  if (visibility === "official_public") return 0;
  if (visibility === "tenant_public") return 1;
  if (visibility === "private") return 2;
  return 9;
}

function normalizeKB(item: RawKB): KnowledgeBase | null {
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

export async function GET() {
  try {
    const raw = await apiFetch<{ items?: RawKB[] } | RawKB[]>("/knowledge-bases", {
      method: "GET",
      session: true,
    });
    const source = Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : [];
    const merged = new Map<string, KnowledgeBase>();
    for (const item of source) {
      const normalized = normalizeKB(item);
      if (!normalized) continue;
      const existing = merged.get(normalized.id);
      if (!existing) {
        merged.set(normalized.id, normalized);
        continue;
      }
      if (visibilityPriority(normalized.visibility) < visibilityPriority(existing.visibility)) {
        merged.set(normalized.id, normalized);
      }
    }
    const items = [...merged.values()].sort((a, b) => {
      const pa = visibilityPriority(a.visibility);
      const pb = visibilityPriority(b.visibility);
      if (pa !== pb) return pa - pb;
      return a.name.localeCompare(b.name, "zh-CN");
    });
    return NextResponse.json({ code: 0, message: "ok", data: { items } });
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

export async function POST(request: Request) {
  try {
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

    const name = body?.name?.trim() ?? "";
    const explicitVisibility = body?.visibility?.trim?.() ?? "";
    const scope = body?.scope?.trim?.() ?? "";
    const visibility =
      explicitVisibility ||
      (scope === "public" ? "tenant_public" : scope === "private" ? "private" : "");
    const description = body?.description?.trim() ?? "";

    if (!name || (visibility !== "private" && visibility !== "tenant_public")) {
      return NextResponse.json(
        { code: 400100, message: "missing name or invalid visibility" },
        { status: 400 }
      );
    }

    const payload: Record<string, unknown> = {
      name,
      visibility,
      ...(description ? { description } : {}),
      ...(body?.defaultChunkStrategy ? { defaultChunkStrategy: body.defaultChunkStrategy } : {}),
      ...(body?.defaultChunkConfig ? { defaultChunkConfig: body.defaultChunkConfig } : {}),
    };

    const raw = await apiFetch<RawKB>("/knowledge-bases", {
      method: "POST",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = normalizeKB(raw);
    if (!data) {
      return NextResponse.json(
        { code: 502001, message: "create knowledge base response missing id" },
        { status: 502 }
      );
    }
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 201 });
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
