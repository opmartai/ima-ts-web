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
  answer_log?: Record<string, unknown>;
  references?: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

function normalizeMessage(
  item: Record<string, unknown>,
  conversationID: string,
  index: number
): Message {
  const id =
    (typeof item.id === "string" && item.id) ||
    (typeof item.messageId === "string" && item.messageId) ||
    `msg_${index + 1}`;
  const createdAt =
    (typeof item.created_at === "string" && item.created_at) ||
    (typeof item.createdAt === "string" && item.createdAt) ||
    new Date().toISOString();
  const content =
    (typeof item.content === "string" && item.content) ||
    (typeof item.text === "string" && item.text) ||
    "";
  const senderTypeRaw =
    (typeof item.sender_type === "string" && item.sender_type) ||
    (typeof item.role === "string" && item.role) ||
    (typeof item.sender === "string" && item.sender) ||
    "user";
  const senderType = senderTypeRaw.toLowerCase();

  return {
    id,
    conversation_id: conversationID,
    sender_type: senderType,
    sender_user_id:
      (typeof item.sender_user_id === "string" && item.sender_user_id) ||
      (typeof item.userId === "string" && item.userId) ||
      null,
    content,
    sequence_no:
      (typeof item.sequence_no === "number" && item.sequence_no) ||
      (typeof item.sequenceNo === "number" && item.sequenceNo) ||
      index + 1,
    created_at: createdAt,
    answer_log:
      typeof item.answer_log === "object" && item.answer_log
        ? (item.answer_log as Record<string, unknown>)
        : undefined,
    references: Array.isArray(item.references)
      ? (item.references as Array<Record<string, unknown>>)
      : undefined,
  };
}

function isSemantic404(status: number, message: string) {
  if (status === 404) return true;
  const text = (message || "").toLowerCase();
  return text.includes("404") || text.includes("not found");
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<Record<string, string>> }
) {
  try {
    const paramsValue = await params;
    const id = (paramsValue.id ?? paramsValue.conversationID ?? "").trim();
    if (!id) {
      return NextResponse.json(
        { code: 400100, message: "missing session id" },
        { status: 400 }
      );
    }

    const raw = await apiFetch<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      `/chat/sessions/${encodeURIComponent(id)}/messages`,
      { method: "GET", session: true }
    );

    const source = Array.isArray(raw)
      ? raw
      : Array.isArray(raw.items)
        ? raw.items
        : [];

    return NextResponse.json({
      code: 0,
      message: "ok",
      data: {
        items: source.map((it, index) => normalizeMessage(it, id, index)),
      },
    });
  } catch (error) {
    const apiError = error as ApiError;
    if (isSemantic404(apiError?.status ?? 500, apiError?.message || "")) {
      return NextResponse.json({
        code: 0,
        message: "ok",
        data: { items: [] },
      });
    }
    const status = typeof apiError?.status === "number" ? apiError.status : 500;
    const code =
      typeof apiError?.code === "number" || typeof apiError?.code === "string"
        ? apiError.code
        : 500001;
    const message = apiError?.message || "request failed";
    return NextResponse.json({ code, message }, { status });
  }
}
