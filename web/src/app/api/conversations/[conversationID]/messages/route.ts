import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type Message = {
  id: string;
  conversation_id: string;
  sender_type: "user" | "ai" | string;
  sender_user_id: string | null;
  content: string;
  content_tokens?: number;
  sequence_no: number;
  created_at: string;
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ conversationID: string }> }
) {
  try {
    const { conversationID } = await params;
    const id = conversationID?.trim?.() ?? "";
    if (!id) {
      return NextResponse.json(
        { code: 400100, message: "missing conversationID" },
        { status: 400 }
      );
    }
    const data = await apiFetch<{ items: Message[] }>(
      `/conversations/${encodeURIComponent(id)}/messages`,
      { method: "GET", session: true }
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
