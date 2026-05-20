import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type MultipartPartsBody = {
  uploadSessionId?: unknown;
  partNumbers?: unknown;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as MultipartPartsBody | null;
    const uploadSessionId =
      typeof body?.uploadSessionId === "string" ? body.uploadSessionId.trim() : "";
    const partNumbers = Array.isArray(body?.partNumbers)
      ? body.partNumbers.filter(
          (value): value is number => typeof value === "number" && Number.isInteger(value) && value > 0
        )
      : [];

    if (!uploadSessionId || partNumbers.length === 0) {
      return NextResponse.json(
        { code: 400100, message: "missing uploadSessionId or invalid partNumbers" },
        { status: 400 }
      );
    }

    const data = await apiFetch("/uploads/multipart/parts", {
      method: "POST",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uploadSessionId, partNumbers }),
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
