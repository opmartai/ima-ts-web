import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type RawDocument = Record<string, unknown>;

function normalizeDocument(input: RawDocument, knowledgeBaseID: string) {
  const id =
    (typeof input.id === "string" && input.id) ||
    (typeof input.documentId === "string" && input.documentId) ||
    "";
  if (!id) return null;
  return {
    id,
    knowledge_base_id:
      (typeof input.knowledge_base_id === "string" && input.knowledge_base_id) ||
      (typeof input.knowledgeBaseId === "string" && input.knowledgeBaseId) ||
      knowledgeBaseID,
    title:
      (typeof input.title === "string" && input.title) ||
      (typeof input.fileName === "string" && input.fileName) ||
      "",
    source_type:
      (typeof input.source_type === "string" && input.source_type) ||
      (typeof input.sourceType === "string" && input.sourceType) ||
      "",
    mime_type:
      (typeof input.mime_type === "string" && input.mime_type) ||
      (typeof input.contentType === "string" && input.contentType) ||
      "",
    parse_status:
      (typeof input.parse_status === "string" && input.parse_status) ||
      (typeof input.parseStatus === "string" && input.parseStatus) ||
      "",
    kb_status:
      (typeof input.kb_status === "string" && input.kb_status) ||
      (typeof input.kbStatus === "string" && input.kbStatus) ||
      "",
    chunk_count:
      (typeof input.chunk_count === "number" && input.chunk_count) ||
      (typeof input.chunkCount === "number" && input.chunkCount) ||
      0,
    created_at:
      (typeof input.created_at === "string" && input.created_at) ||
      (typeof input.createdAt === "string" && input.createdAt) ||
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

    const raw = await apiFetch<{ items?: RawDocument[] } | RawDocument[]>(
      `/knowledge-bases/${encodeURIComponent(kbID)}/documents`,
      { method: "GET", session: true }
    );
    const source = Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : [];
    const items = source
      .map((item) => normalizeDocument(item, kbID))
      .filter((it): it is NonNullable<ReturnType<typeof normalizeDocument>> => !!it);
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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const kbID = id?.trim?.() ?? "";
    if (!kbID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }

    const body = await request.formData();
    let fileEntry: File | null = null;
    for (const [, value] of body.entries()) {
      if (value instanceof File && value.size > 0) {
        fileEntry = value;
        break;
      }
    }
    if (!fileEntry) {
      return NextResponse.json({ code: 400100, message: "missing file" }, { status: 400 });
    }

    const upstreamForm = new FormData();
    upstreamForm.append("file", fileEntry);
    for (const [key, value] of body.entries()) {
      if (value instanceof File) continue;
      upstreamForm.append(key, value);
    }

    const data = await apiFetch(
      `/knowledge-bases/${encodeURIComponent(kbID)}/documents`,
      {
        method: "POST",
        session: true,
        body: upstreamForm,
      }
    );
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 202 });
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
