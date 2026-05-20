import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type RawDocument = Record<string, unknown>;

function normalizeDocument(input: RawDocument) {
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
      "",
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
    updated_at:
      (typeof input.updated_at === "string" && input.updated_at) ||
      (typeof input.updatedAt === "string" && input.updatedAt) ||
      "",
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const docID = id?.trim?.() ?? "";
    if (!docID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }
    const raw = await apiFetch<RawDocument>(`/documents/${encodeURIComponent(docID)}`, {
      method: "GET",
      session: true,
    });
    const data = normalizeDocument(raw);
    if (!data) {
      return NextResponse.json({ code: 404001, message: "document not found" }, { status: 404 });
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
    const docID = id?.trim?.() ?? "";
    if (!docID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }
    await apiFetch(`/documents/${encodeURIComponent(docID)}`, {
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
