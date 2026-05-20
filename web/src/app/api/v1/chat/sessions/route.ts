import { NextResponse } from "next/server";
import { ApiError, apiFetch } from "@/lib/backend";

type RawConversation = Record<string, unknown>;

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

function normalizeConversation(item: RawConversation): Conversation | null {
  const id = typeof item.id === "string" ? item.id : "";
  if (!id) return null;

  const createdAt =
    (typeof item.created_at === "string" && item.created_at) ||
    (typeof item.createdAt === "string" && item.createdAt) ||
    new Date().toISOString();
  const updatedAt =
    (typeof item.updated_at === "string" && item.updated_at) ||
    (typeof item.updatedAt === "string" && item.updatedAt) ||
    createdAt;
  const lastMessageAt =
    (typeof item.last_message_at === "string" && item.last_message_at) ||
    (typeof item.lastMessageAt === "string" && item.lastMessageAt) ||
    null;

  return {
    id,
    organization_id:
      (typeof item.organization_id === "string" && item.organization_id) ||
      (typeof item.organizationId === "string" && item.organizationId) ||
      "",
    user_id:
      (typeof item.user_id === "string" && item.user_id) ||
      (typeof item.userId === "string" && item.userId) ||
      "",
    title: (typeof item.title === "string" && item.title) || "新对话",
    status: (typeof item.status === "string" && item.status) === "archived" ? "archived" : "active",
    last_message_at: lastMessageAt,
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

export async function GET() {
  try {
    const raw = await apiFetch<{ items?: RawConversation[] } | RawConversation[]>("/chat/sessions", {
      method: "GET",
      session: true,
    });
    const source = Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : [];
    const items = source
      .map((item) => normalizeConversation(item))
      .filter((item): item is Conversation => !!item);
    return NextResponse.json({ code: 0, message: "ok", data: { items } });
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

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { title?: string; knowledgeBaseIds?: string[] }
      | null;
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const knowledgeBaseIds = Array.isArray(body?.knowledgeBaseIds)
      ? body.knowledgeBaseIds.filter((item): item is string => typeof item === "string" && !!item)
      : [];

    const raw = await apiFetch<RawConversation>("/chat/sessions", {
      method: "POST",
      session: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(title ? { title } : {}),
        ...(knowledgeBaseIds.length > 0 ? { knowledgeBaseIds } : {}),
      }),
    });
    const data = normalizeConversation(raw);
    if (!data) {
      return NextResponse.json(
        { code: 502001, message: "create session response missing id" },
        { status: 502 }
      );
    }
    return NextResponse.json({ code: 0, message: "ok", data }, { status: 201 });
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
