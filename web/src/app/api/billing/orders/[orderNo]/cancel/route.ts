import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ orderNo: string }> }
) {
  try {
    const { orderNo } = await params;
    const id = orderNo?.trim?.() ?? "";
    if (!id) {
      return NextResponse.json(
        { code: 400100, message: "missing orderNo" },
        { status: 400 }
      );
    }
    const data = await apiFetch(
      `/billing/orders/${encodeURIComponent(id)}/cancel`,
      { method: "POST", user: true }
    );
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
