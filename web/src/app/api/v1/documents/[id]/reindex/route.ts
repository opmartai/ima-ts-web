import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const docID = id?.trim?.() ?? "";
    if (!docID) {
      return NextResponse.json({ code: 400100, message: "missing id" }, { status: 400 });
    }
    const data = await apiFetch(`/documents/${encodeURIComponent(docID)}/reindex`, {
      method: "POST",
      session: true,
    });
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
