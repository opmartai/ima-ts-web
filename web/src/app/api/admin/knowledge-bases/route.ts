import { NextResponse } from "next/server";
import { apiFetch, ApiError } from "@/lib/backend";

type KnowledgeBase = {
  id: string;
  organization_id: string;
  name: string;
  description?: string;
  scope: "private" | "public";
  status: string;
  version: number;
  created_at: string;
  updated_at: string;
};

type ListResponse = { items: KnowledgeBase[] };

export async function GET() {
  try {
    const data = await apiFetch<ListResponse>("/admin/knowledge-bases", {
      method: "GET",
      admin: true,
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status =
      typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { name?: string; description?: string; scope?: "private" | "public" }
      | null;
    const name = body?.name?.trim() ?? "";
    if (!name) {
      return NextResponse.json(
        { code: 400100, message: "missing name" },
        { status: 400 }
      );
    }
    const scope = body?.scope ?? "private";
    const description = body?.description ?? "";

    const data = await apiFetch<KnowledgeBase>("/admin/knowledge-bases", {
      method: "POST",
      admin: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, scope }),
    });
    return NextResponse.json({ code: 0, message: "ok", data });
  } catch (error) {
    const apiError = error as ApiError;
    const status =
      typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
