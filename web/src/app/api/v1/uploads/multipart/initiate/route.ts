import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type MultipartInitiateBody = {
  knowledgeBaseId?: unknown;
  fileName?: unknown;
  fileSizeBytes?: unknown;
  contentType?: unknown;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as MultipartInitiateBody | null;
    const knowledgeBaseId = typeof body?.knowledgeBaseId === "string" ? body.knowledgeBaseId.trim() : "";
    const fileName = typeof body?.fileName === "string" ? body.fileName.trim() : "";
    const fileSizeBytes =
      typeof body?.fileSizeBytes === "number"
        ? body.fileSizeBytes
        : typeof body?.fileSizeBytes === "string"
          ? Number(body.fileSizeBytes)
          : NaN;
    const contentType = typeof body?.contentType === "string" ? body.contentType.trim() : "";

    if (!knowledgeBaseId || !fileName || !Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
      return NextResponse.json(
        { code: 400100, message: "missing knowledgeBaseId/fileName or invalid fileSizeBytes" },
        { status: 400 }
      );
    }

    const data = await apiFetch("/uploads/multipart/initiate", {
      method: "POST",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        knowledgeBaseId,
        fileName,
        fileSizeBytes,
        ...(contentType ? { contentType } : {}),
      }),
    });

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
