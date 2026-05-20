import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type EmbeddingModelResponse = {
  provider?: string;
  model?: string;
};

export async function GET() {
  try {
    const data = await apiFetch<EmbeddingModelResponse>("/models/embedding", {
      method: "GET",
      session: true,
    });
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ message }, { status });
  }
}
