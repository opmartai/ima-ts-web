import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type KnowledgeBase = {
  id: string;
  name: string;
  description?: string;
  scope?: "private" | "public" | string;
  status?: string;
  updated_at?: string;
};

export async function GET() {
  try {
    const data = await apiFetch<{ items: KnowledgeBase[] }>("/admin/knowledge-bases", {
      method: "GET",
      session: true,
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
