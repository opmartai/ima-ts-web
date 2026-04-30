import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type UsageConsumeBody = {
  resource_type?: "question" | "token";
  quantity?: number;
  source_type?: string;
  source_id?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as UsageConsumeBody | null;
    const resourceType = body?.resource_type;
    const quantity = body?.quantity;
    const sourceType = body?.source_type?.trim() ?? "";
    const sourceId = body?.source_id?.trim() ?? "";

    if (
      (resourceType !== "question" && resourceType !== "token") ||
      typeof quantity !== "number" ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      return NextResponse.json(
        { code: 400100, message: "invalid input" },
        { status: 400 }
      );
    }

    const data = await apiFetch("/billing/usage/consume", {
      method: "POST",
      user: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resource_type: resourceType,
        quantity,
        ...(sourceType ? { source_type: sourceType } : {}),
        ...(sourceId ? { source_id: sourceId } : {}),
      }),
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
