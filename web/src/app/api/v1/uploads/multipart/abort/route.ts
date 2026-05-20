import { NextResponse } from "next/server";
import {
  API_BASE_URL,
  ApiError,
  getSessionAccessToken,
  resolveTenantIdForToken,
} from "@/lib/backend";

type MultipartAbortBody = {
  uploadSessionId?: unknown;
};

export async function POST(request: Request) {
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      return NextResponse.json({ code: 401001, message: "missing token" }, { status: 401 });
    }

    const body = (await request.json().catch(() => null)) as MultipartAbortBody | null;
    const uploadSessionId =
      typeof body?.uploadSessionId === "string" ? body.uploadSessionId.trim() : "";

    if (!uploadSessionId) {
      return NextResponse.json({ code: 400100, message: "missing uploadSessionId" }, { status: 400 });
    }

    const tenantId = await resolveTenantIdForToken(token);
    const upstream = await fetch(`${API_BASE_URL}/uploads/multipart/abort`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(tenantId ? { "x-tenant-id": tenantId } : {}),
      },
      body: JSON.stringify({ uploadSessionId }),
      cache: "no-store",
    });

    if (upstream.status === 204) {
      return new Response(null, { status: 204 });
    }

    const contentType = upstream.headers.get("content-type") ?? "";
    const json = contentType.includes("application/json") ? await upstream.json().catch(() => null) : null;

    if (!upstream.ok) {
      const message =
        json && typeof json === "object" && typeof (json as Record<string, unknown>).message === "string"
          ? ((json as Record<string, unknown>).message as string)
          : "request failed";
      const code =
        json &&
        typeof json === "object" &&
        (typeof (json as Record<string, unknown>).code === "number" ||
          typeof (json as Record<string, unknown>).code === "string")
          ? ((json as Record<string, unknown>).code as number | string)
          : upstream.status;
      return NextResponse.json({ code, message }, { status: upstream.status });
    }

    if (json && typeof json === "object") {
      const record = json as Record<string, unknown>;
      if (typeof record.code === "number" && record.code !== 0) {
        const message = typeof record.message === "string" ? record.message : "request failed";
        return NextResponse.json({ code: record.code, message }, { status: upstream.status });
      }
      const data = "data" in record ? record.data : record;
      return NextResponse.json({ code: 0, message: "ok", data });
    }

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
