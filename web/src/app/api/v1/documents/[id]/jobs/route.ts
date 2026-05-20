import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type RawJob = Record<string, unknown>;

function normalizeJob(input: RawJob) {
  const id =
    (typeof input.id === "string" && input.id) ||
    (typeof input.jobId === "string" && input.jobId) ||
    "";
  if (!id) return null;
  return {
    id,
    document_id:
      (typeof input.document_id === "string" && input.document_id) ||
      (typeof input.documentId === "string" && input.documentId) ||
      "",
    type: (typeof input.type === "string" && input.type) || "",
    status: (typeof input.status === "string" && input.status) || "",
    progress:
      typeof input.progress === "number"
        ? input.progress
        : typeof input.progress === "string"
          ? Number(input.progress) || 0
          : 0,
    error_message:
      (typeof input.error_message === "string" && input.error_message) ||
      (typeof input.errorMessage === "string" && input.errorMessage) ||
      null,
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

    const raw = await apiFetch<{ items?: RawJob[] } | RawJob[]>(
      `/documents/${encodeURIComponent(docID)}/jobs`,
      { method: "GET", session: true }
    );
    const source = Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : [];
    const items = source
      .map((item) => normalizeJob(item))
      .filter((it): it is NonNullable<ReturnType<typeof normalizeJob>> => !!it);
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