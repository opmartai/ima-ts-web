import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type CompleteBody = {
  uploadSessionId?: unknown;
  etag?: unknown;
  fileSizeBytes?: unknown;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as CompleteBody | null;
    const uploadSessionId =
      typeof body?.uploadSessionId === "string" ? body.uploadSessionId.trim() : "";
    const etag = typeof body?.etag === "string" ? body.etag.trim() : "";
    const fileSizeBytes =
      typeof body?.fileSizeBytes === "number"
        ? body.fileSizeBytes
        : typeof body?.fileSizeBytes === "string"
          ? Number(body.fileSizeBytes)
          : NaN;

    if (!uploadSessionId) {
      return NextResponse.json({ code: 400100, message: "missing uploadSessionId" }, { status: 400 });
    }

    const payload: Record<string, unknown> = { uploadSessionId };
    if (etag) payload.etag = etag;
    if (Number.isFinite(fileSizeBytes) && fileSizeBytes > 0) payload.fileSizeBytes = fileSizeBytes;

    const data = await apiFetch("/uploads/complete", {
      method: "POST",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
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
