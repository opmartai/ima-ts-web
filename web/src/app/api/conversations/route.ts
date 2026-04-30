import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type Conversation = {
  id: string;
  organization_id: string;
  user_id: string;
  title: string;
  status: "active" | "archived";
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    const data = await apiFetch<{ items: Conversation[] }>(`/conversations${qs}`, {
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

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { title?: string }
      | null;
    const title =
      body && typeof body.title === "string" ? body.title.trim() : "";

    const data = await apiFetch<Conversation>("/conversations", {
      method: "POST",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title || undefined }),
    });
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 201 });
  } catch (error) {
    const apiError = error as ApiError;
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code = typeof apiError?.code === "number" ? apiError.code : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
