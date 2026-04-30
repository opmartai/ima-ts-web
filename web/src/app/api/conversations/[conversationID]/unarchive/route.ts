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

export async function PATCH(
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
    const data = await apiFetch<Conversation>(
      `/conversations/${encodeURIComponent(id)}/unarchive`,
      { method: "PATCH", session: true }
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
