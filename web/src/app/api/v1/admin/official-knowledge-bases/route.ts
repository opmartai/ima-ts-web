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

function normalizeKB(item: RawKB): KnowledgeBase | null {
  const id = typeof item.id === "string" ? item.id : "";
  if (!id) return null;
  const visibility =
    (typeof item.visibility === "string" && item.visibility) ||
    (typeof item.scope === "string" && item.scope) ||
    "official_public";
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

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | {
          name?: string;
          description?: string;
          defaultChunkStrategy?: string;
          defaultChunkConfig?: unknown;
        }
      | null;

    const name = body?.name?.trim() ?? "";
    const description = body?.description?.trim() ?? "";
    const defaultChunkStrategy = body?.defaultChunkStrategy?.trim();

    if (!name) {
      return NextResponse.json({ code: 400100, message: "missing name" }, { status: 400 });
    }

    const payload: Record<string, unknown> = {
      name,
      ...(description ? { description } : {}),
      ...(defaultChunkStrategy ? { defaultChunkStrategy } : {}),
      ...(body && "defaultChunkConfig" in body ? { defaultChunkConfig: body.defaultChunkConfig } : {}),
    };

    const raw = await apiFetch<RawKB>("/admin/official-knowledge-bases", {
      method: "POST",
      admin: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = normalizeKB(raw);
    if (!data) {
      return NextResponse.json(
        { code: 502001, message: "create official knowledge base response missing id" },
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
