import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type MultipartCompleteBody = {
  uploadSessionId?: unknown;
  parts?: unknown;
  fileSizeBytes?: unknown;
  etag?: unknown;
};

type CompletedPart = {
  partNumber: number;
  etag: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as MultipartCompleteBody | null;
    const uploadSessionId =
      typeof body?.uploadSessionId === "string" ? body.uploadSessionId.trim() : "";
    const etag = typeof body?.etag === "string" ? body.etag.trim() : "";
    const fileSizeBytes =
      typeof body?.fileSizeBytes === "number"
        ? body.fileSizeBytes
        : typeof body?.fileSizeBytes === "string"
          ? Number(body.fileSizeBytes)
          : NaN;

    const parts = Array.isArray(body?.parts)
      ? body.parts
          .map((part) => {
            const item = part && typeof part === "object" ? (part as Record<string, unknown>) : null;
            const partNumber = item && typeof item.partNumber === "number" ? item.partNumber : NaN;
            const partEtag = item && typeof item.etag === "string" ? item.etag.trim() : "";
            if (!Number.isInteger(partNumber) || partNumber <= 0 || !partEtag) return null;
            return { partNumber, etag: partEtag } satisfies CompletedPart;
          })
          .filter((part): part is CompletedPart => !!part)
      : [];

    if (!uploadSessionId || parts.length === 0) {
      return NextResponse.json(
        { code: 400100, message: "missing uploadSessionId or invalid parts" },
        { status: 400 }
      );
    }

    const payload: Record<string, unknown> = { uploadSessionId, parts };
    if (Number.isFinite(fileSizeBytes) && fileSizeBytes > 0) payload.fileSizeBytes = fileSizeBytes;
    if (etag) payload.etag = etag;

    const data = await apiFetch("/uploads/multipart/complete", {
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
