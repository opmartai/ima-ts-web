"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";
import { clearLocalApiCache, fetchWithUserAutoRefresh } from "@/lib/clientAuth";

type ThinkingMode = "fast" | "deep";
type ModelId = "deepseek";
type AuthMode = "wechat" | "admin";
type AnswerReference = {
  document_id: string;
  title: string;
  snippet?: string;
};
type ChatMessage = {
  id: string;
  sender: "user" | "ai";
  content: string;
  references?: AnswerReference[];
};
type KnowledgeBase = {
  id: string;
  name: string;
  description?: string;
  scope?: string;
  status?: string;
};

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let index = 0;
  let textIndex = 0;

  const pushText = (value: string) => {
    if (!value) return;
    nodes.push(value);
  };

  while (index < text.length) {
    const rest = text.slice(index);
    const linkMatch = rest.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/);
    if (linkMatch) {
      nodes.push(
        <a
          className={styles.markdownLink}
          href={linkMatch[2]}
          key={`${keyPrefix}-link-${textIndex++}`}
          rel="noreferrer"
          target="_blank"
        >
          {linkMatch[1]}
        </a>
      );
      index += linkMatch[0].length;
      continue;
    }

    const citationMatch = rest.match(/^\[(\d+(?:\s*,\s*\d+)*)\]/);
    if (citationMatch) {
      citationMatch[1].split(/\s*,\s*/).forEach((value) => {
        nodes.push(
          <span className={styles.markdownCitation} key={`${keyPrefix}-cite-${textIndex++}`}>
            {value}
          </span>
        );
      });
      index += citationMatch[0].length;
      continue;
    }

    if (rest.startsWith("**")) {
      const end = text.indexOf("**", index + 2);
      if (end !== -1) {
        nodes.push(
          <strong key={`${keyPrefix}-strong-${textIndex++}`}>
            {renderInlineMarkdown(text.slice(index + 2, end), `${keyPrefix}-strong-${textIndex}`)}
          </strong>
        );
        index = end + 2;
        continue;
      }
    }

    if (rest.startsWith("`")) {
      const end = text.indexOf("`", index + 1);
      if (end !== -1) {
        nodes.push(
          <code className={styles.markdownCode} key={`${keyPrefix}-code-${textIndex++}`}>
            {text.slice(index + 1, end)}
          </code>
        );
        index = end + 1;
        continue;
      }
    }

    const nextSpecial = rest.search(/(\*\*|`|\[)/);
    if (nextSpecial > 0) {
      pushText(rest.slice(0, nextSpecial));
      index += nextSpecial;
    } else {
      pushText(text[index]);
      index += 1;
    }
  }

  return nodes;
}

function isMarkdownBlockStart(line: string) {
  return /^(#{1,6})\s+/.test(line) || /^(\d+)\.\s+/.test(line) || /^[-*]\s+/.test(line);
}

function renderMarkdown(content: string) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = Math.min(heading[1].length, 3);
      const children = renderInlineMarkdown(heading[2], `md-heading-${index}`);
      if (level === 1) {
        blocks.push(
          <h2 className={styles.markdownHeading} key={`md-heading-${index}`}>
            {children}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3 className={styles.markdownHeading} key={`md-heading-${index}`}>
            {children}
          </h3>
        );
      } else {
        blocks.push(
          <h4 className={styles.markdownHeading} key={`md-heading-${index}`}>
            {children}
          </h4>
        );
      }
      index += 1;
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: ReactNode[] = [];
      while (index < lines.length) {
        const item = lines[index].trim().match(/^\d+\.\s+(.+)$/);
        if (!item) break;
        items.push(
          <li key={`md-ol-${index}`}>
            {renderInlineMarkdown(item[1], `md-ol-${index}`)}
          </li>
        );
        index += 1;
        while (index < lines.length && !lines[index].trim()) index += 1;
      }
      blocks.push(
        <ol className={styles.markdownList} key={`md-ol-block-${index}`}>
          {items}
        </ol>
      );
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: ReactNode[] = [];
      while (index < lines.length) {
        const item = lines[index].trim().match(/^[-*]\s+(.+)$/);
        if (!item) break;
        items.push(
          <li key={`md-ul-${index}`}>
            {renderInlineMarkdown(item[1], `md-ul-${index}`)}
          </li>
        );
        index += 1;
        while (index < lines.length && !lines[index].trim()) index += 1;
      }
      blocks.push(
        <ul className={styles.markdownList} key={`md-ul-block-${index}`}>
          {items}
        </ul>
      );
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length) {
      const current = lines[index].trim();
      if (!current) break;
      if (paragraph.length > 0 && isMarkdownBlockStart(current)) break;
      paragraph.push(current);
      index += 1;
    }
    blocks.push(
      <p className={styles.markdownParagraph} key={`md-p-${index}`}>
        {renderInlineMarkdown(paragraph.join(" "), `md-p-${index}`)}
      </p>
    );
  }

  return blocks;
}

function normalizeReference(value: unknown): AnswerReference | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const documentId =
    typeof record.document_id === "string"
      ? record.document_id
      : typeof record.documentID === "string"
        ? record.documentID
        : "";
  const rawTitle = typeof record.title === "string" ? record.title.trim() : "";
  const snippet = typeof record.snippet === "string" ? record.snippet.trim() : "";
  if (!documentId && !rawTitle && !snippet) return null;
  const title =
    rawTitle
      ? rawTitle
      : documentId || "参考资料";
  return { document_id: documentId, title, snippet };
}

function normalizeReferences(value: unknown): AnswerReference[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const refs: AnswerReference[] = [];
  value.forEach((item) => {
    const ref = normalizeReference(item);
    if (!ref) return;
    const key = `${ref.document_id}|${ref.title}|${ref.snippet ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    refs.push(ref);
  });
  return refs;
}

function mapConversationMessages(items: Array<Record<string, unknown>>): ChatMessage[] {
  return items
    .map((it) => {
      const mid = typeof it.id === "string" ? it.id : `msg_${Math.random()}`;
      const senderType =
        typeof it.sender_type === "string"
          ? it.sender_type
          : typeof it.role === "string"
            ? it.role
            : typeof it.sender === "string"
              ? it.sender
              : "user";
      const normalizedSender = senderType.toLowerCase();
      const sender: "user" | "ai" =
        normalizedSender === "ai" ||
        normalizedSender === "assistant" ||
        normalizedSender === "model"
          ? "ai"
          : "user";
      const content = typeof it.content === "string" ? it.content : "";
      const references = normalizeReferences(
        it.references ??
          (typeof it.answer_log === "object" && it.answer_log
            ? (it.answer_log as Record<string, unknown>).references
            : undefined)
      );
      return { id: mid, sender, content, references };
    })
    .filter((m) => !!m.content);
}

async function fetchConversationMessages(id: string) {
  const response = await fetchWithUserAutoRefresh(
    `/api/conversations/${encodeURIComponent(id)}/messages`,
    { method: "GET" }
  );
  const json = (await response.json().catch(() => null)) as
    | {
        code: number;
        message?: string;
        data?: { items?: Array<Record<string, unknown>> };
      }
    | null;
  if (!response.ok || !json || json.code !== 0) {
    throw new Error(json?.message || "获取消息失败");
  }
  const items = Array.isArray(json.data?.items) ? json.data.items : [];
  return mapConversationMessages(items);
}

function extractStreamContent(payload: unknown) {
  const obj = payload as Record<string, unknown>;
  const dataObj = (obj.data ?? null) as Record<string, unknown> | null;
  const answerObj =
    dataObj && typeof dataObj.answer === "object"
      ? (dataObj.answer as Record<string, unknown>)
      : typeof obj.answer === "object"
        ? (obj.answer as Record<string, unknown>)
        : null;
  const choices = dataObj && Array.isArray((dataObj as any).choices)
    ? ((dataObj as any).choices as any[])
    : Array.isArray((obj as any).choices)
      ? ((obj as any).choices as any[])
      : null;
  const deltaObj =
    dataObj && typeof (dataObj as any).delta === "object"
      ? ((dataObj as any).delta as Record<string, unknown>)
      : null;

  return (
    (answerObj && typeof answerObj.content === "string"
      ? (answerObj.content as string)
      : null) ??
    (typeof obj.content === "string" ? (obj.content as string) : null) ??
    (typeof obj.delta === "string" ? (obj.delta as string) : null) ??
    (dataObj && typeof (dataObj as any).content === "string"
      ? ((dataObj as any).content as string)
      : null) ??
    (dataObj && typeof (dataObj as any).delta === "string"
      ? ((dataObj as any).delta as string)
      : null) ??
    (deltaObj && typeof deltaObj.content === "string"
      ? (deltaObj.content as string)
      : null) ??
    (choices &&
    choices[0] &&
    choices[0].delta &&
    typeof choices[0].delta.content === "string"
      ? (choices[0].delta.content as string)
      : null) ??
    (choices &&
    choices[0] &&
    choices[0].message &&
    typeof choices[0].message.content === "string"
      ? (choices[0].message.content as string)
      : null) ??
    (choices && choices[0] && typeof choices[0].text === "string"
      ? (choices[0].text as string)
      : null) ??
    ""
  );
}

function extractReferences(payload: unknown) {
  const obj = payload as Record<string, unknown>;
  const dataObj = (obj.data ?? null) as Record<string, unknown> | null;
  const answerLog =
    dataObj && typeof dataObj.answer_log === "object"
      ? (dataObj.answer_log as Record<string, unknown>)
      : typeof obj.answer_log === "object"
        ? (obj.answer_log as Record<string, unknown>)
        : null;
  return normalizeReferences(
    (dataObj && dataObj.references) ?? obj.references ?? answerLog?.references
  );
}

function revealStepFor(content: string) {
  if (content.length > 1200) return 10;
  if (content.length > 600) return 7;
  if (content.length > 240) return 5;
  return 3;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function HomeClient({
  initialAuthParam,
  initialIsAdmin,
  initialIsUser,
  initialUserName,
  initialConversationId,
}: {
  initialAuthParam: string;
  initialIsAdmin: boolean;
  initialIsUser: boolean;
  initialUserName: string;
  initialConversationId: string;
}) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [dsOpen, setDsOpen] = useState(false);
  const [webSearchOn, setWebSearchOn] = useState(true);
  const [thinkingMode, setThinkingMode] = useState<ThinkingMode>("fast");
  const [model, setModel] = useState<ModelId>("deepseek");
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const [isLoggedIn, setIsLoggedIn] = useState(initialIsAdmin || initialIsUser);
  const [displayName, setDisplayName] = useState(initialUserName || "用户");
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(initialAuthParam === "admin");
  const [authMode, setAuthMode] = useState<AuthMode>(
    initialAuthParam === "admin" ? "admin" : "wechat"
  );
  const [userAuthMode, setUserAuthMode] = useState<"login" | "register">("login");
  const [userNickname, setUserNickname] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userPassword, setUserPassword] = useState("");
  const [userPasswordVisible, setUserPasswordVisible] = useState(false);
  const [userAuthError, setUserAuthError] = useState("");
  const [userToast, setUserToast] = useState("");
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPasswordVisible, setAdminPasswordVisible] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState("");
  const dsWrapRef = useRef<HTMLDivElement | null>(null);
  const dsDropdownRef = useRef<HTMLDivElement | null>(null);
  const avatarWrapRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const convWrapRef = useRef<HTMLDivElement | null>(null);
  const convDropdownRef = useRef<HTMLDivElement | null>(null);
  const kbWrapRef = useRef<HTMLDivElement | null>(null);
  const kbDropdownRef = useRef<HTMLDivElement | null>(null);
  const initialConversationLoadedRef = useRef("");
  const [dsPopoverStyle, setDsPopoverStyle] = useState<
    Record<string, string | number>
  >({});
  const [convPopoverStyle, setConvPopoverStyle] = useState<
    Record<string, string | number>
  >({});
  const [kbPopoverStyle, setKbPopoverStyle] = useState<
    Record<string, string | number>
  >({});
  const canSend = prompt.trim().length > 0;
  const userName = isAdmin ? "管理员" : displayName;
  const dsLabel = thinkingMode === "deep" ? "DS 深度" : "DS 快速";
  const canAdminLogin =
    adminUsername.trim().length > 0 && adminPassword.trim().length > 0;
  const userEmailTrim = userEmail.trim();
  const userNicknameTrim = userNickname.trim();
  const userPasswordTrim = userPassword.trim();
  const userEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmailTrim);
  const userPasswordValid = userPasswordTrim.length >= 8;
  const canUserSubmit =
    userEmailValid &&
    userPasswordValid &&
    (userAuthMode === "login" || userNicknameTrim.length > 0);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [convOpen, setConvOpen] = useState(false);
  const [convLoading, setConvLoading] = useState(false);
  const [convError, setConvError] = useState("");
  const [conversations, setConversations] = useState<
    Array<{
      id: string;
      title: string;
      status: string;
      last_message_at: string | null;
      updated_at: string;
    }>
  >([]);
  const [kbOpen, setKbOpen] = useState(false);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbError, setKbError] = useState("");
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [selectedKnowledgeBase, setSelectedKnowledgeBase] =
    useState<KnowledgeBase | null>(null);
  const [referenceDialog, setReferenceDialog] = useState<{
    references: AnswerReference[];
    index: number;
  } | null>(null);

  const canChatSend = canSend && !chatSending;
  const chatActive = messages.length > 0 || chatSending;
  const chatTurns = useMemo(() => {
    const turns: Array<{ id: string; question: string; answers: ChatMessage[] }> = [];
    let current: { id: string; question: string; answers: ChatMessage[] } | null = null;

    for (const message of messages) {
      if (message.sender === "user") {
        current = { id: message.id, question: message.content, answers: [] };
        turns.push(current);
        continue;
      }

      if (!current) {
        current = { id: message.id, question: "", answers: [] };
        turns.push(current);
      }
      current.answers.push(message);
    }

    return turns;
  }, [messages]);
  const chatDateText = useMemo(() => {
    const date = new Date();
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    const hh = String(date.getHours()).padStart(2, "0");
    const min = String(date.getMinutes()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }, []);

  const closeConversations = useCallback(() => {
    setConvOpen(false);
    setConvError("");
  }, []);

  const closeKnowledgeBases = useCallback(() => {
    setKbOpen(false);
    setKbError("");
  }, []);

  const closeAuth = useCallback(() => {
    setAuthOpen(false);
    setAdminLoginError("");
    setUserAuthError("");
    router.replace("/");
  }, [router]);

  useEffect(() => {
    if (!userToast) return;
    const timer = window.setTimeout(() => setUserToast(""), 2000);
    return () => window.clearTimeout(timer);
  }, [userToast]);

  useEffect(() => {
    if (initialAuthParam !== "error") return;
    setAuthOpen(true);
    setAuthMode("wechat");
    setUserAuthMode("login");
    setUserToast("Google 登录失败，请重试");
  }, [initialAuthParam]);

  const handleLogout = useCallback(() => {
    setIsLoggedIn(false);
    setIsAdmin(false);
    setAvatarMenuOpen(false);
    setConversationId(null);
    setMessages([]);
    setChatError("");
    setChatSending(false);
    closeConversations();
    closeKnowledgeBases();
    closeAuth();
    setDsOpen(false);
    const url = isAdmin ? "/api/admin/auth/logout" : "/api/auth/logout";
    fetch(url, { method: "POST" }).catch(() => {});
    clearLocalApiCache();
    router.refresh();
  }, [closeAuth, closeConversations, closeKnowledgeBases, isAdmin, router]);

  useEffect(() => {
    if (!isLoggedIn || isAdmin) return;

    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetchWithUserAutoRefresh("/api/auth/me", {
          method: "GET",
          signal: controller.signal,
        });
        if (!response.ok) {
          if (response.status === 401) handleLogout();
          return;
        }
        const json = (await response.json().catch(() => null)) as
          | {
              code: number;
              data?: { user?: { nickname?: string; email?: string } };
            }
          | null;
        if (!json || json.code !== 0) return;
        const nickname =
          typeof json.data?.user?.nickname === "string"
            ? json.data.user.nickname.trim()
            : "";
        const email =
          typeof json.data?.user?.email === "string"
            ? json.data.user.email.trim()
            : "";
        const nextName = nickname || email;
        if (nextName) setDisplayName(nextName);
      } catch {
        // ignore
      }
    })();

    return () => controller.abort();
  }, [handleLogout, isLoggedIn, isAdmin]);

  useEffect(() => {
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [messages, chatSending]);

  const ensureConversation = async (firstMessage: string) => {
    if (conversationId) return conversationId;
    const title = firstMessage.slice(0, 18);
    const response = await fetchWithUserAutoRefresh("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const json = (await response.json().catch(() => null)) as
      | { code: number; message?: string; request_id?: string; data?: { id?: string } }
      | null;
    if (!response.ok || !json || json.code !== 0) {
      const rid = json?.request_id ? `（req ${json.request_id}）` : "";
      throw new Error(`${json?.message || "创建对话失败"}${rid}`);
    }
    const id = typeof json.data?.id === "string" ? json.data.id : "";
    if (!id) throw new Error("创建对话失败");
    setConversationId(id);
    setConversations((prev) => {
      if (prev.some((item) => item.id === id)) return prev;
      return [
        {
          id,
          title: title || "新对话",
          status: "active",
          last_message_at: null,
          updated_at: new Date().toISOString(),
        },
        ...prev,
      ];
    });
    return id;
  };

  const sendChat = async () => {
    setChatError("");
    if (!canSend) return;
    if (!isLoggedIn) {
      setAuthOpen(true);
      return;
    }
    if (chatSending) return;

    const text = prompt.trim();
    if (!text) return;
    setPrompt("");
    setChatSending(true);

    const localUserId = `local_user_${Date.now()}`;
    setMessages((prev) => [...prev, { id: localUserId, sender: "user", content: text }]);

    try {
      const convId = await ensureConversation(text);
      const knowledgePayload = selectedKnowledgeBase
        ? {
            knowledge_base_scope: selectedKnowledgeBase.scope ?? "",
            knowledge_base_id: selectedKnowledgeBase.id,
          }
        : { knowledge_base_scope: "" };
      setSelectedKnowledgeBase(null);
      setKbOpen(false);
      // 默认走流式 SSE；失败再降级到非流式
      const aiId = `local_ai_${Date.now()}`;
      setMessages((prev) => [...prev, { id: aiId, sender: "ai", content: "" }]);

      const streamResponse = await fetchWithUserAutoRefresh(
        "/api/chat/completions/stream",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: convId,
            message: text,
            ...knowledgePayload,
          }),
        }
      );

      if (streamResponse.ok && streamResponse.body) {
        const reader = streamResponse.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let done = false;
        let aggregated = "";
        let streamReferences: AnswerReference[] = [];

        const applyContent = (content: string) => {
          setMessages((prev) => {
            const index = prev.findIndex((m) => m.id === aiId);
            if (index < 0) return prev;
            const next = prev.slice();
            next[index] = { ...next[index], content };
            return next;
          });
        };

        const applyDelta = async (content: string) => {
          if (!content) return;
          // 兼容两种流式形态：
          // 1) 每次推送增量 delta
          // 2) 每次推送当前完整 content（此时应替换而非累加）
          const nextContent = content.startsWith(aggregated)
            ? content
            : aggregated + content;
          if (nextContent.length <= aggregated.length) {
            aggregated = nextContent;
            applyContent(aggregated);
            return;
          }

          const step = revealStepFor(nextContent);
          for (let index = aggregated.length + step; index < nextContent.length; index += step) {
            aggregated = nextContent.slice(0, index);
            applyContent(aggregated);
            await wait(8);
          }
          aggregated = nextContent;
          applyContent(aggregated);
        };

        const applyReferences = (nextRefs: AnswerReference[]) => {
          if (nextRefs.length === 0) return;
          const merged = normalizeReferences([...streamReferences, ...nextRefs]);
          streamReferences = merged;
          setMessages((prev) => {
            const index = prev.findIndex((m) => m.id === aiId);
            if (index < 0) return prev;
            const next = prev.slice();
            next[index] = { ...next[index], references: merged };
            return next;
          });
        };

        const processRawEvent = async (rawEvent: string) => {
          const lines = rawEvent.split(/\r?\n/);
          const dataLines: string[] = [];
          let eventName = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
          }
          const data = (dataLines.length > 0 ? dataLines.join("\n") : rawEvent).trim();
          if (!data) return;
          if (data === "[DONE]") {
            done = true;
            return;
          }

          let payload: unknown = null;
          try {
            payload = JSON.parse(data);
          } catch {
            if (eventName !== "citation") await applyDelta(data);
            return;
          }

          const obj = payload as Record<string, unknown>;
          if (eventName === "citation") {
            const ref = normalizeReference(payload);
            if (ref) applyReferences([ref]);
            return;
          }
          if (eventName === "error") {
            const errorMessage =
              typeof obj.message === "string" ? obj.message : "发送失败";
            throw new Error(errorMessage);
          }
          const code = typeof obj.code === "number" ? obj.code : 0;
          const message = typeof obj.message === "string" ? obj.message : "";
          const requestId = typeof obj.request_id === "string" ? obj.request_id : "";
          if (code && code !== 0) {
            const rid = requestId ? `（req ${requestId}）` : "";
            throw new Error(`${message || "发送失败"}${rid}`);
          }

          applyReferences(extractReferences(payload));
          await applyDelta(extractStreamContent(payload));
        };

        while (!done) {
          const result = await reader.read();
          if (result.done) break;
          buffer += decoder.decode(result.value, { stream: true });

          for (;;) {
            const match = buffer.match(/\r?\n\r?\n/);
            if (!match || typeof match.index !== "number") break;
            const rawEvent = buffer.slice(0, match.index);
            buffer = buffer.slice(match.index + match[0].length);
            await processRawEvent(rawEvent);
            if (done) break;
          }
        }

        buffer += decoder.decode();
        if (!done && buffer.trim()) await processRawEvent(buffer);

        if (!aggregated.trim()) {
          const freshMessages = await fetchConversationMessages(convId).catch(() => []);
          if (freshMessages.length > 0) {
            setMessages(freshMessages);
          } else {
            // 空响应时把占位气泡移除，避免留下空白
            setMessages((prev) => prev.filter((m) => m.id !== aiId));
          }
        }

        setConversations((prev) =>
          prev.map((item) =>
            item.id === convId
              ? { ...item, last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() }
              : item
          )
        );
        return;
      }

      // fallback non-stream
      const response = await fetchWithUserAutoRefresh("/api/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: convId,
          message: text,
          ...knowledgePayload,
        }),
      });

      const json = (await response.json().catch(() => null)) as
        | {
            code: number;
            message?: string;
            request_id?: string;
            data?: {
              answer?: { content?: string; id?: string };
              references?: AnswerReference[];
              answer_log?: { references?: AnswerReference[] };
            };
          }
        | null;

      if (!response.ok || !json || json.code !== 0) {
        const rid = json?.request_id ? `（req ${json.request_id}）` : "";
        setChatError(`${json?.message || "发送失败"}${rid}`);
        setMessages((prev) => prev.filter((m) => m.id !== aiId));
        return;
      }

      const content =
        typeof json.data?.answer?.content === "string" ? json.data.answer.content : "";
      const id = typeof json.data?.answer?.id === "string" ? json.data.answer.id : "";
      const references = extractReferences(json);
      if (content) {
        setMessages((prev) => {
          const index = prev.findIndex((m) => m.id === aiId);
          if (index < 0) {
            return [...prev, { id: id || aiId, sender: "ai", content: "", references }];
          }
          const next = prev.slice();
          next[index] = { ...next[index], content: "", id: id || aiId, references };
          return next;
        });
        const finalId = id || aiId;
        const step = revealStepFor(content);
        for (let index = step; index < content.length; index += step) {
          const visible = content.slice(0, index);
          setMessages((prev) => {
            const messageIndex = prev.findIndex((m) => m.id === finalId || m.id === aiId);
            if (messageIndex < 0) return prev;
            const next = prev.slice();
            next[messageIndex] = { ...next[messageIndex], content: visible };
            return next;
          });
          await wait(8);
        }
        setMessages((prev) => {
          const messageIndex = prev.findIndex((m) => m.id === finalId || m.id === aiId);
          if (messageIndex < 0) return prev;
          const next = prev.slice();
          next[messageIndex] = { ...next[messageIndex], content };
          return next;
        });
        setConversations((prev) =>
          prev.map((item) =>
            item.id === convId
              ? {
                  ...item,
                  last_message_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                }
              : item
          )
        );
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== aiId));
      }
    } catch (e) {
      setChatError((e as Error)?.message || "网络错误，请稍后重试");
    } finally {
      setChatSending(false);
    }
  };

  const handleGoogleAuth = async () => {
    setUserAuthError("");
    if (googleAuthLoading) return;

    try {
      setGoogleAuthLoading(true);
      const response = await fetch("/api/auth/oauth/google", { method: "GET" });
      const json = (await response.json().catch(() => null)) as
        | { code: number; message?: string; data?: { auth_url?: string } }
        | null;

      if (!response.ok || !json || json.code !== 0) {
        setUserAuthError(json?.message || "获取 Google 登录链接失败");
        return;
      }

      const authUrl =
        typeof json.data?.auth_url === "string" ? json.data.auth_url : "";
      if (!authUrl) {
        setUserAuthError("获取 Google 登录链接失败");
        return;
      }

      if (authUrl.includes("%3CCHANGE_ME%3E") || authUrl.includes("<CHANGE_ME>")) {
        setUserAuthError("后端未配置 Google OAuth（client_id 还是 <CHANGE_ME>）");
        return;
      }

      window.location.href = authUrl;
    } catch {
      setUserAuthError("网络错误，请稍后重试");
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleUserAuth = async () => {
    setUserAuthError("");
    if (!canUserSubmit) return;

    if (!userEmailValid) {
      setUserAuthError("请输入有效邮箱");
      return;
    }
    if (!userPasswordValid) {
      setUserAuthError("密码至少 8 位（建议包含字母和数字）");
      return;
    }

    const endpoint =
      userAuthMode === "login" ? "/api/auth/login" : "/api/auth/register";
    const payload =
      userAuthMode === "login"
        ? { email: userEmailTrim, password: userPasswordTrim }
        : { email: userEmailTrim, password: userPasswordTrim, nickname: userNicknameTrim };

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await response.json().catch(() => null)) as
        | {
            code: number;
            message?: string;
            data?: { user?: { nickname?: string; email?: string } };
          }
        | null;

      if (!response.ok || !json || json.code !== 0) {
        setUserAuthError(json?.message || "操作失败");
        return;
      }

      setIsAdmin(false);
      setIsLoggedIn(true);
      clearLocalApiCache();

      if (userAuthMode === "register") {
        setDisplayName(userNicknameTrim || userEmailTrim);
        setUserNickname("");
        setUserEmail("");
        setUserPassword("");
        setUserPasswordVisible(false);
        setUserAuthMode("login");
        setUserToast("注册成功");
        router.refresh();
        closeAuth();
        return;
      }

      const nicknameFromApi =
        typeof json.data?.user?.nickname === "string"
          ? json.data.user.nickname.trim()
          : "";
      const emailFromApi =
        typeof json.data?.user?.email === "string"
          ? json.data.user.email.trim()
          : "";
      setDisplayName(nicknameFromApi || emailFromApi || userEmailTrim);
      closeAuth();
      router.refresh();
    } catch {
      setUserAuthError("网络错误，请稍后重试");
    }
  };

  const handleAdminLogin = async () => {
    setAdminLoginError("");
    if (!canAdminLogin) return;

    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: adminUsername, password: adminPassword }),
      });
      const json = (await response.json().catch(() => null)) as
        | {
            code: number;
            message?: string;
            data?: { user?: { nickname?: string; email?: string } };
          }
        | null;

      if (!response.ok || !json || json.code !== 0) {
        setAdminLoginError(json?.message || "登录失败");
        return;
      }

      setIsAdmin(true);
      setIsLoggedIn(true);
      clearLocalApiCache();
      const nicknameFromApi =
        typeof json.data?.user?.nickname === "string"
          ? json.data.user.nickname.trim()
          : "";
      const emailFromApi =
        typeof json.data?.user?.email === "string"
          ? json.data.user.email.trim()
          : "";
      setDisplayName(nicknameFromApi || emailFromApi || adminUsername);
      closeAuth();
      router.refresh();
    } catch {
      setAdminLoginError("网络错误，请稍后重试");
    }
  };

  useEffect(() => {
    if (!dsOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && dsWrapRef.current?.contains(target)) return;
      setDsOpen(false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDsOpen(false);
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [dsOpen]);

  useEffect(() => {
    if (!dsOpen) {
      setDsPopoverStyle({});
      return;
    }

    const anchor = dsWrapRef.current;
    const dropdown = dsDropdownRef.current;
    if (!anchor || !dropdown) return;

    const clamp = (value: number, min: number, max: number) =>
      Math.min(Math.max(value, min), max);

    const update = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const dropdownRect = dropdown.getBoundingClientRect();
      const gutter = 8;
      const gap = 12;

      const width = dropdownRect.width || 320;
      const height = dropdownRect.height || 240;

      const left = clamp(
        anchorRect.left,
        gutter,
        window.innerWidth - width - gutter
      );

      const topDown = anchorRect.bottom + gap;
      const topUp = anchorRect.top - height - gap;
      const openUp =
        topDown + height > window.innerHeight - gutter && topUp >= gutter;
      const top = clamp(
        openUp ? topUp : topDown,
        gutter,
        window.innerHeight - height - gutter
      );

      setDsPopoverStyle({ left, top, visibility: "visible" });
    };

    setDsPopoverStyle({ left: 0, top: 0, visibility: "hidden" });
    const raf = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [dsOpen]);

  useEffect(() => {
    if (!authOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAuth();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [authOpen, closeAuth]);

  useEffect(() => {
    if (!referenceDialog) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReferenceDialog(null);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [referenceDialog]);

  useEffect(() => {
    if (!avatarMenuOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && avatarWrapRef.current?.contains(target)) return;
      setAvatarMenuOpen(false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAvatarMenuOpen(false);
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [avatarMenuOpen]);

  useEffect(() => {
    if (!convOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && convWrapRef.current?.contains(target)) return;
      setConvOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConvOpen(false);
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [convOpen]);

  useEffect(() => {
    if (!kbOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && kbWrapRef.current?.contains(target)) return;
      setKbOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setKbOpen(false);
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [kbOpen]);

  useEffect(() => {
    if (!convOpen) {
      setConvPopoverStyle({});
      return;
    }

    const anchor = convWrapRef.current;
    const dropdown = convDropdownRef.current;
    if (!anchor || !dropdown) return;

    const clamp = (value: number, min: number, max: number) =>
      Math.min(Math.max(value, min), max);

    const update = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const dropdownRect = dropdown.getBoundingClientRect();
      const gutter = 8;
      const gap = 12;

      const width = dropdownRect.width || 320;
      const height = dropdownRect.height || 260;

      const left = clamp(
        anchorRect.left,
        gutter,
        window.innerWidth - width - gutter
      );

      const topDown = anchorRect.bottom + gap;
      const topUp = anchorRect.top - height - gap;
      const openUp =
        topDown + height > window.innerHeight - gutter && topUp >= gutter;
      const top = clamp(
        openUp ? topUp : topDown,
        gutter,
        window.innerHeight - height - gutter
      );

      setConvPopoverStyle({ left, top, visibility: "visible" });
    };

    setConvPopoverStyle({ left: 0, top: 0, visibility: "hidden" });
    const raf = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [convOpen, convLoading, conversations.length]);

  useEffect(() => {
    if (!kbOpen) {
      setKbPopoverStyle({});
      return;
    }

    const anchor = kbWrapRef.current;
    const dropdown = kbDropdownRef.current;
    if (!anchor || !dropdown) return;

    const clamp = (value: number, min: number, max: number) =>
      Math.min(Math.max(value, min), max);

    const update = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const dropdownRect = dropdown.getBoundingClientRect();
      const gutter = 8;
      const gap = 12;
      const width = dropdownRect.width || 320;
      const height = dropdownRect.height || 240;
      const left = clamp(
        anchorRect.left + anchorRect.width / 2 - width / 2,
        gutter,
        window.innerWidth - width - gutter
      );
      const topDown = anchorRect.bottom + gap;
      const topUp = anchorRect.top - height - gap;
      const openUp =
        topDown + height > window.innerHeight - gutter && topUp >= gutter;
      const top = clamp(
        openUp ? topUp : topDown,
        gutter,
        window.innerHeight - height - gutter
      );
      setKbPopoverStyle({ left, top, visibility: "visible" });
    };

    setKbPopoverStyle({ left: 0, top: 0, visibility: "hidden" });
    const raf = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [kbOpen, kbLoading, knowledgeBases.length]);

  const loadConversations = async () => {
    if (!isLoggedIn) return;
    if (convLoading) return;
    setConvLoading(true);
    setConvError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/conversations", {
        method: "GET",
      });
      const json = (await response.json().catch(() => null)) as
        | {
            code: number;
            message?: string;
            data?: { items?: Array<Record<string, unknown>> };
          }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        setConvError(json?.message || "获取对话失败");
        return;
      }
      const items = Array.isArray(json.data?.items) ? json.data?.items : [];
      const mapped = items
        .map((it) => {
          const id = typeof it.id === "string" ? it.id : "";
          const title = typeof it.title === "string" ? it.title : "未命名对话";
          const status = typeof it.status === "string" ? it.status : "active";
          const lastRaw =
            typeof it.last_message_at === "string" || it.last_message_at === null
              ? (it.last_message_at as string | null)
              : null;
          const last =
            typeof lastRaw === "string" && lastRaw.startsWith("0001-")
              ? null
              : lastRaw;
          const updatedAt = typeof it.updated_at === "string" ? it.updated_at : "";
          return { id, title, status, last_message_at: last, updated_at: updatedAt };
        })
        .filter((it) => !!it.id)
        // 后端列表可能会返回 archived；当前“历史对话”下拉仅展示活跃对话
        .filter((it) => it.status !== "archived")
        .sort((a, b) => {
          const left = new Date(b.last_message_at ?? b.updated_at).getTime();
          const right = new Date(a.last_message_at ?? a.updated_at).getTime();
          return left - right;
        });
      setConversations(mapped);
    } catch {
      setConvError("网络错误，请稍后重试");
    } finally {
      setConvLoading(false);
    }
  };

  const loadKnowledgeBases = async () => {
    if (!isLoggedIn) return;
    if (kbLoading) return;
    setKbLoading(true);
    setKbError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/knowledge-bases", {
        method: "GET",
      });
      const json = (await response.json().catch(() => null)) as
        | {
            code: number;
            message?: string;
            data?: { items?: Array<Record<string, unknown>> };
          }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        if (response.status === 401 || response.status === 403) {
          setKbError("当前账号没有知识库权限");
        } else {
          setKbError(json?.message || "获取知识库失败");
        }
        return;
      }
      const items = Array.isArray(json.data?.items) ? json.data.items : [];
      const mapped = items
        .map((it) => {
          const id = typeof it.id === "string" ? it.id : "";
          const name = typeof it.name === "string" ? it.name : "未命名知识库";
          const description =
            typeof it.description === "string" ? it.description : "";
          const scope = typeof it.scope === "string" ? it.scope : "";
          const status = typeof it.status === "string" ? it.status : "";
          return { id, name, description, scope, status };
        })
        .filter((item) => item.id);
      setKnowledgeBases(mapped);
    } catch {
      setKbError("网络错误，请稍后重试");
    } finally {
      setKbLoading(false);
    }
  };

  const openConversation = async (id: string) => {
    if (!id) return;
    setChatError("");
    setConvError("");
    setConversationId(id);
    setMessages([]);
    closeConversations();
    setChatSending(true);
    try {
      const mapped = await fetchConversationMessages(id);
      setMessages(mapped);
    } catch (error) {
      setChatError((error as Error)?.message || "网络错误，请稍后重试");
    } finally {
      setChatSending(false);
    }
  };

  useEffect(() => {
    if (!initialConversationId || !isLoggedIn) return;
    if (initialConversationLoadedRef.current === initialConversationId) return;
    initialConversationLoadedRef.current = initialConversationId;
    void openConversation(initialConversationId);
  }, [initialConversationId, isLoggedIn]);

  const archiveConversation = async (id: string) => {
    if (!id) return;
    if (!isLoggedIn) return;
    try {
      const response = await fetchWithUserAutoRefresh(
        `/api/conversations/${encodeURIComponent(id)}/archive`,
        { method: "PATCH" }
      );
      const json = (await response.json().catch(() => null)) as
        | { code: number; message?: string }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        setConvError(json?.message || "归档失败");
        return;
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) {
        setConversationId(null);
        setMessages([]);
      }
    } catch {
      setConvError("网络错误，请稍后重试");
    }
  };

  return (
    <div className={styles.frame}>
      <div className={styles.body}>
        <aside className={styles.sidebar} aria-label="侧边栏">
          <div className={styles.avatarWrap} ref={avatarWrapRef}>
            <button
              className={`${styles.avatarBtn} ${
                isLoggedIn ? styles.avatarBtnLoggedIn : ""
              }`}
              type="button"
              aria-label="用户头像"
              onClick={() => {
                setDsOpen(false);
                if (!isLoggedIn) {
                  setAvatarMenuOpen(false);
                  setAuthOpen(true);
                  return;
                }
                setAuthOpen(false);
                setAvatarMenuOpen((value) => !value);
              }}
            >
              {isLoggedIn ? (
                <img className={styles.avatarImg} src="/avatar.svg" alt="" />
              ) : (
                <svg
                  className={styles.avatarIcon}
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M12 12.2c2.2 0 4-1.8 4-4s-1.8-4-4-4-4 1.8-4 4 1.8 4 4 4Z"
                    fill="currentColor"
                  />
                  <path
                    d="M4.8 20c0-3.5 3.2-6.4 7.2-6.4s7.2 2.9 7.2 6.4v.6H4.8V20Z"
                    fill="currentColor"
                  />
                </svg>
              )}
            </button>

            {isLoggedIn && avatarMenuOpen ? (
              <div className={styles.avatarMenu} role="menu" aria-label="用户菜单">
                <button
                  className={styles.avatarMenuHeaderBtn}
                  type="button"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    router.push("/me");
                  }}
                >
                  <img
                    className={styles.avatarMenuAvatar}
                    src="/avatar.svg"
                    alt=""
                    aria-hidden="true"
                  />
                  <div className={styles.avatarMenuName}>{userName}</div>
                </button>
                <div className={styles.avatarMenuDivider} aria-hidden="true" />
                {isAdmin ? (
                  <>
                    {[
                      ["monitoring", "监控与审计"],
                      ["knowledge", "知识库管理"],
                      ["plans", "订阅计划管理"],
                      ["orders", "订单管理"],
                    ].map(([view, label]) => (
                      <button
                        className={styles.avatarMenuItem}
                        type="button"
                        role="menuitem"
                        key={view}
                        onClick={() => {
                          setAvatarMenuOpen(false);
                          setDsOpen(false);
                          closeAuth();
                          router.push(`/admin?view=${view}`);
                        }}
                      >
                        <svg
                          className={styles.avatarMenuItemIcon}
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M4.5 7.5h15v9c0 1.1-.9 2-2 2h-11c-1.1 0-2-.9-2-2v-9Z"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M4.5 9.5h15"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                          <path
                            d="M8 6.5h8"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                        </svg>
                        <span>{label}</span>
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <button
                      className={styles.avatarMenuItem}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAvatarMenuOpen(false);
                        setDsOpen(false);
                        setAuthOpen(false);
                        router.push("/subscribe");
                      }}
                    >
                      <svg
                        className={styles.avatarMenuItemIcon}
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M4.5 7.5h15v9c0 1.1-.9 2-2 2h-11c-1.1 0-2-.9-2-2v-9Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M4.5 9.5h15"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                        <path
                          d="M8 6.5h8"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>订阅</span>
                    </button>

                    <button
                      className={styles.avatarMenuItem}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAvatarMenuOpen(false);
                        setDsOpen(false);
                        setAuthOpen(false);
                        router.push("/organization");
                      }}
                    >
                      <svg
                        className={styles.avatarMenuItemIcon}
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M7 7.5a5 5 0 0 1 10 0v1.3H7V7.5Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M5.5 20v-7.2c0-.9.7-1.6 1.6-1.6h9.8c.9 0 1.6.7 1.6 1.6V20"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M9.2 14.2h5.6"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>组织</span>
                    </button>

                  </>
                )}

                <button
                  className={`${styles.avatarMenuItem} ${styles.avatarMenuItemDanger}`}
                  type="button"
                  role="menuitem"
                  onPointerDown={handleLogout}
                  onTouchStart={handleLogout}
                  onClick={handleLogout}
                >
                  <svg
                    className={styles.avatarMenuItemIcon}
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M10 7V5.5A2.5 2.5 0 0 1 12.5 3h6A2.5 2.5 0 0 1 21 5.5v13A2.5 2.5 0 0 1 18.5 21h-6A2.5 2.5 0 0 1 10 18.5V17"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M3 12h10"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M7 8l-4 4 4 4"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>退出</span>
                </button>
              </div>
            ) : null}
          </div>
          <div className={styles.sidebarSpacer} />
          <button
            className={styles.sidebarIconBtn}
            type="button"
            aria-label="历史记录"
            onClick={() => {
              if (!isLoggedIn) {
                setAuthOpen(true);
                return;
              }
              router.push("/history");
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 8v5l3 2"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M4.7 12a7.3 7.3 0 1 0 2.1-5.15"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <path
                d="M4.8 5.1v3.8h3.8"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </aside>

        <main
          className={`${styles.stage} ${
            chatActive ? styles.stageChatting : styles.stageIdle
          }`}
        >
          {chatActive ? (
            <section className={styles.chat} aria-label="对话内容">
              <div className={styles.chatPage}>
                <button
                  className={styles.chatBack}
                  type="button"
                  aria-label="返回新对话"
                  onClick={() => {
                    setConversationId(null);
                    setMessages([]);
                    setChatError("");
                  }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M15 5 8 12l7 7"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <div className={styles.chatScroll} ref={chatScrollRef}>
                  <div className={styles.chatArticle}>
                    {chatTurns.map((turn, index) => (
                      <article className={styles.chatTurn} key={turn.id}>
                        {turn.question ? (
                          <header className={styles.chatQuestion}>
                            <h1 className={styles.chatTitle}>{turn.question}</h1>
                            <div className={styles.chatTime}>{chatDateText}</div>
                          </header>
                        ) : null}

                        {turn.answers
                          .filter((answer) => answer.content.trim())
                          .map((answer) => (
                            <section className={styles.answerBlock} key={answer.id}>
                              <div className={styles.answerByline}>
                                <img
                                  className={styles.answerLogo}
                                  src="/avatar.svg"
                                  alt=""
                                  aria-hidden="true"
                                />
                                <span>expert</span>
                              </div>
                              <div className={styles.answerContent}>
                                {renderMarkdown(answer.content)}
                              </div>
                              {answer.references && answer.references.length > 0 ? (
                                <div className={styles.referenceWrap}>
                                  <button
                                    className={styles.referenceSummary}
                                    type="button"
                                    onClick={() =>
                                      setReferenceDialog({
                                        references: answer.references ?? [],
                                        index: 0,
                                      })
                                    }
                                  >
                                    <span className={styles.referenceText}>
                                      引用 {answer.references.length} 篇资料作为参考
                                    </span>
                                    <span className={styles.referencePills} aria-hidden="true">
                                      {answer.references.slice(0, 4).map((ref, refIndex) => (
                                        <span
                                          className={styles.referencePill}
                                          key={`${answer.id}-ref-${ref.document_id}-${refIndex}`}
                                        >
                                          {refIndex + 1}
                                        </span>
                                      ))}
                                    </span>
                                    <svg
                                      className={styles.referenceChevron}
                                      width="18"
                                      height="18"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      aria-hidden="true"
                                    >
                                      <path
                                        d="m9 6 6 6-6 6"
                                        stroke="currentColor"
                                        strokeWidth="2.2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </button>
                                </div>
                              ) : null}
                            </section>
                          ))}

                        {chatSending &&
                        index === chatTurns.length - 1 &&
                        !turn.answers.some((answer) => answer.content.trim()) ? (
                          <section className={styles.answerBlock}>
                            <div className={styles.answerByline}>
                              <img
                                className={styles.answerLogo}
                                src="/avatar.svg"
                                alt=""
                                aria-hidden="true"
                              />
                              <span>expert</span>
                            </div>
                            <div className={styles.answerContent}>正在思考…</div>
                          </section>
                        ) : null}
                      </article>
                    ))}
                    {chatSending && chatTurns.length === 0 ? (
                      <article className={styles.chatTurn}>
                        <section className={styles.answerBlock}>
                          <div className={styles.answerByline}>
                            <img
                              className={styles.answerLogo}
                              src="/avatar.svg"
                              alt=""
                              aria-hidden="true"
                            />
                            <span>expert</span>
                          </div>
                          <div className={styles.answerContent}>正在思考…</div>
                        </section>
                      </article>
                    ) : null}
                    {chatError ? (
                      <div className={styles.chatError} role="alert">
                        错误：{chatError}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          <section
            className={`${styles.composer} ${
              chatActive ? styles.composerChatting : styles.composerIdle
            }`}
            aria-label="提问输入区"
          >
            <div className={styles.composerCard}>
              <textarea
                className={styles.composerInput}
                placeholder="有问题尽管问expert"
                rows={1}
                aria-label="输入问题"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  if (event.shiftKey) return;
                  event.preventDefault();
                  void sendChat();
                }}
              />

              <div className={styles.composerToolbar}>
                <div className={styles.chipRow}>
                  <div className={styles.convWrap} ref={convWrapRef}>
                    <button
                      className={styles.chipBtn}
                      type="button"
                      aria-haspopup="dialog"
                      aria-expanded={convOpen}
                      onClick={() => {
                        if (!isLoggedIn) {
                          setAuthOpen(true);
                          return;
                        }
                        setConvOpen((v) => {
                          const next = !v;
                          if (next) void loadConversations();
                          return next;
                        });
                      }}
                    >
                      <svg
                        className={styles.chipIcon}
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M7.5 18.5 5 21V6.5C5 5.4 5.9 4.5 7 4.5h10c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2H9.25L7.5 18.5Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className={styles.chipText}>历史对话</span>
                      <svg
                        className={`${styles.caret} ${convOpen ? styles.caretOpen : ""}`}
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 9l6 6 6-6"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>

                    {convOpen ? (
                      <div
                        ref={convDropdownRef}
                        className={`${styles.dsDropdown} ${styles.histDropdown}`}
                        style={convPopoverStyle}
                        role="dialog"
                        aria-label="历史对话"
                      >
                        <div className={styles.dsRow}>
                          <div className={styles.dsRowLeft}>
                            <svg
                              className={styles.dsRowIcon}
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M7.5 18.5 5 21V6.5C5 5.4 5.9 4.5 7 4.5h10c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2H9.25L7.5 18.5Z"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className={styles.dsRowTitle}>对话列表</span>
                          </div>
                          <button
                            className={styles.convHeaderBtn}
                            type="button"
                            onClick={() => {
                              setConversationId(null);
                              setMessages([]);
                              closeConversations();
                            }}
                          >
                            新对话
                          </button>
                        </div>
                        <div className={styles.divider} aria-hidden="true" />

                        {convError ? (
                          <div className={styles.convEmpty}>{convError}</div>
                        ) : convLoading ? (
                          <div className={styles.convEmpty}>加载中…</div>
                        ) : conversations.length === 0 ? (
                          <div className={styles.convEmpty}>暂无对话</div>
                        ) : (
                          <div className={`${styles.modelList} ${styles.histList}`}>
                            {conversations.map((c) => (
                              <div key={c.id} className={styles.histRow}>
                                <button
                                  className={`${styles.modelOption} ${
                                    c.id === conversationId ? styles.modelOptionActive : ""
                                  }`}
                                  type="button"
                                  onClick={() => void openConversation(c.id)}
                                >
                                  <span className={styles.modelText}>
                                    <span className={styles.modelName}>{c.title}</span>
                                    <span className={styles.modelDesc}>
                                      {(() => {
                                        const dateRaw = c.last_message_at ?? c.updated_at ?? "";
                                        const date =
                                          dateRaw && dateRaw.startsWith("0001-01-01")
                                            ? ""
                                            : dateRaw
                                              ? dateRaw.slice(0, 10)
                                              : "";
                                        return `${c.status}${date ? ` · ${date}` : ""}`;
                                      })()}
                                    </span>
                                  </span>
                                </button>
                                <button
                                  className={styles.convHeaderBtn}
                                  type="button"
                                  onClick={() => void archiveConversation(c.id)}
                                >
                                  归档
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>

                  <div className={styles.dsWrap} ref={dsWrapRef}>
                    <button
                      className={`${styles.chipBtn} ${
                        dsOpen ? styles.chipBtnActive : ""
                      }`}
                      type="button"
                      aria-haspopup="dialog"
                      aria-expanded={dsOpen}
                      onClick={() => setDsOpen((value) => !value)}
                    >
                      <svg
                        className={styles.chipIcon}
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        />
                        <path
                          d="M3 12h18"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                        <path
                          d="M12 3c2.4 2.2 4 5.3 4 9s-1.6 6.8-4 9c-2.4-2.2-4-5.3-4-9s1.6-6.8 4-9Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className={styles.chipText}>{dsLabel}</span>
                      <svg
                        className={`${styles.caret} ${
                          dsOpen ? styles.caretOpen : ""
                        }`}
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 9l6 6 6-6"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>

                    {dsOpen ? (
                      <div
                        ref={dsDropdownRef}
                        className={styles.dsDropdown}
                        style={dsPopoverStyle}
                        role="dialog"
                        aria-label={`${dsLabel}设置`}
                      >
                        <div className={styles.dsRow}>
                          <div className={styles.dsRowLeft}>
                            <svg
                              className={styles.dsRowIcon}
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z"
                                stroke="currentColor"
                                strokeWidth="1.8"
                              />
                              <path
                                d="M3 12h18"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                              />
                              <path
                                d="M12 3c2.4 2.2 4 5.3 4 9s-1.6 6.8-4 9c-2.4-2.2-4-5.3-4-9s1.6-6.8 4-9Z"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className={styles.dsRowTitle}>联网搜索</span>
                          </div>
                          <label
                            className={`${styles.switch} ${
                              webSearchOn ? styles.switchOn : ""
                            }`}
                            aria-label="联网搜索"
                          >
                            <input
                              className={styles.switchInput}
                              type="checkbox"
                              checked={webSearchOn}
                              onChange={(event) => setWebSearchOn(event.target.checked)}
                            />
                            <span className={styles.switchTrack} aria-hidden="true">
                              <span className={styles.switchThumb} aria-hidden="true" />
                            </span>
                          </label>
                        </div>

                        <div className={styles.divider} aria-hidden="true" />

                        <div className={styles.dsRow}>
                          <div className={styles.dsRowLeft}>
                            <svg
                              className={styles.dsRowIcon}
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M7 9c-1.657 0-3 1.343-3 3s1.343 3 3 3c2.2 0 3.8-3 5-3s2.8 3 5 3c1.657 0 3-1.343 3-3s-1.343-3-3-3c-2.2 0-3.8 3-5 3S9.2 9 7 9Z"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className={styles.dsRowTitle}>思考模式</span>
                          </div>
                          <div
                            className={styles.segment}
                            role="radiogroup"
                            aria-label="思考模式"
                          >
                            <button
                              className={`${styles.segmentBtn} ${
                                thinkingMode === "fast" ? styles.segmentBtnActive : ""
                              }`}
                              type="button"
                              role="radio"
                              aria-checked={thinkingMode === "fast"}
                              onClick={() => setThinkingMode("fast")}
                            >
                              快速
                            </button>
                            <button
                              className={`${styles.segmentBtn} ${
                                thinkingMode === "deep" ? styles.segmentBtnActive : ""
                              }`}
                              type="button"
                              role="radio"
                              aria-checked={thinkingMode === "deep"}
                              onClick={() => setThinkingMode("deep")}
                            >
                              深度
                            </button>
                          </div>
                        </div>

                        <div className={styles.divider} aria-hidden="true" />

                        <div className={styles.modelList} aria-label="模型选择">
                          {(["deepseek"] as const).map((id) => (
                            <button
                              key={id}
                              className={`${styles.modelOption} ${
                                model === id ? styles.modelOptionActive : ""
                              }`}
                              type="button"
                              onClick={() => setModel(id)}
                            >
                              <span className={styles.modelText}>
                                <span
                                  className={`${styles.modelName} ${
                                    model === id ? styles.modelNameActive : ""
                                  }`}
                                >
                                  DeepSeek
                                </span>
                                <span className={styles.modelDesc}>通用逻辑推理</span>
                              </span>
                              {model === id ? (
                                <span className={styles.checkIcon} aria-hidden="true">
                                  ✓
                                </span>
                              ) : null}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className={styles.kbWrap} ref={kbWrapRef}>
                    <button
                      className={`${styles.iconCircle} ${styles.kbAtBtn} ${
                        kbOpen || selectedKnowledgeBase ? styles.chipBtnActive : ""
                      }`}
                      type="button"
                      aria-haspopup="dialog"
                      aria-expanded={kbOpen}
                      aria-label="选择知识库"
                      onClick={() => {
                        if (!isLoggedIn) {
                          setAuthOpen(true);
                          return;
                        }
                        setKbOpen((value) => {
                          const next = !value;
                          if (next) void loadKnowledgeBases();
                          return next;
                        });
                      }}
                    >
                      <span className={styles.atGlyph}>@</span>
                    </button>

                    {selectedKnowledgeBase ? (
                      <button
                        className={styles.kbSelected}
                        type="button"
                        title={selectedKnowledgeBase.name}
                        onClick={() => setSelectedKnowledgeBase(null)}
                      >
                        @{selectedKnowledgeBase.name}
                        <span aria-hidden="true">x</span>
                      </button>
                    ) : null}

                    {kbOpen ? (
                      <div
                        ref={kbDropdownRef}
                        className={`${styles.dsDropdown} ${styles.kbDropdown}`}
                        style={kbPopoverStyle}
                        role="dialog"
                        aria-label="个人知识库"
                      >
                        <div className={styles.kbDropdownTitle}>个人知识库</div>
                        {kbError ? (
                          <div className={styles.convEmpty}>{kbError}</div>
                        ) : kbLoading ? (
                          <div className={styles.convEmpty}>加载中…</div>
                        ) : knowledgeBases.length === 0 ? (
                          <div className={styles.convEmpty}>暂无知识库</div>
                        ) : (
                          <div className={styles.kbList}>
                            {knowledgeBases.map((kb) => (
                              <button
                                className={`${styles.kbOption} ${
                                  selectedKnowledgeBase?.id === kb.id
                                    ? styles.kbOptionActive
                                    : ""
                                }`}
                                key={kb.id}
                                type="button"
                                onClick={() => {
                                  setSelectedKnowledgeBase(kb);
                                  setKbOpen(false);
                                }}
                              >
                                <span className={styles.kbIcon} aria-hidden="true" />
                                <span className={styles.kbOptionText}>
                                  <span className={styles.kbOptionName}>{kb.name}</span>
                                  <span className={styles.kbOptionMeta}>
                                    {kb.scope || "默认范围"}
                                  </span>
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className={styles.actionRow}>
                  <button className={styles.iconSquare} type="button" aria-label="附件">
                    <svg
                      className={styles.iconSvg}
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M9.5 12.5 15 7c1.4-1.4 3.6-1.4 5 0s1.4 3.6 0 5l-8.2 8.2c-2.2 2.2-5.7 2.2-7.9 0-2.2-2.2-2.2-5.7 0-7.9l8-8"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  <button className={styles.iconSquare} type="button" aria-label="剪刀">
                    <svg
                      className={styles.iconSvg}
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M4.5 8.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0ZM4.5 15.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0Z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      />
                      <path
                        d="M9 9.2 20 4M9 14.8 20 20"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>

                  <button
                    className={`${styles.iconCircle} ${styles.sendBtn} ${
                      canSend ? styles.sendBtnActive : ""
                    }`}
                    type="button"
                    aria-label="发送"
                    disabled={!canChatSend}
                    onClick={() => void sendChat()}
                  >
                    <svg
                      className={styles.iconSvg}
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M20 4 3 11.3l7.3 2.4L12.7 21 20 4Z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M20 4 10.3 13.7"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>

      {referenceDialog ? (
        <div className={styles.modalOverlay} role="presentation">
          <button
            className={styles.modalBackdrop}
            type="button"
            aria-label="关闭参考资料弹窗"
            onPointerDown={() => setReferenceDialog(null)}
            onTouchStart={() => setReferenceDialog(null)}
            onClick={() => setReferenceDialog(null)}
          />
          <div
            className={styles.referenceDialog}
            role="dialog"
            aria-modal="true"
            aria-label="引用资料"
          >
            <button
              className={styles.modalClose}
              type="button"
              aria-label="关闭"
              onClick={() => setReferenceDialog(null)}
            >
              <svg
                className={styles.iconSvg}
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 6l12 12M18 6 6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            <div className={styles.referenceDialogHead}>
              <div className={styles.referenceDialogEyebrow}>
                引用 {referenceDialog.references.length} 篇资料作为参考
              </div>
              <h2 className={styles.referenceDialogTitle}>
                参考资料 {referenceDialog.index + 1}
              </h2>
              {referenceDialog.references[referenceDialog.index]?.title ? (
                <div className={styles.referenceDialogSource}>
                  {referenceDialog.references[referenceDialog.index]?.title}
                </div>
              ) : null}
            </div>

            <div className={styles.referenceTabs} aria-label="引用资料列表">
              {referenceDialog.references.map((ref, index) => (
                <button
                  className={`${styles.referenceTab} ${
                    index === referenceDialog.index ? styles.referenceTabActive : ""
                  }`}
                  type="button"
                  key={`${ref.document_id}-${index}`}
                  aria-label={`查看第 ${index + 1} 篇参考资料`}
                  onClick={() => setReferenceDialog({ ...referenceDialog, index })}
                >
                  {index + 1}
                </button>
              ))}
            </div>

            <div className={styles.referenceSnippet}>
              {referenceDialog.references[referenceDialog.index]?.snippet ||
                "这条参考资料没有返回片段内容。"}
            </div>

            {referenceDialog.references[referenceDialog.index]?.document_id &&
            referenceDialog.references[referenceDialog.index]?.document_id !==
              referenceDialog.references[referenceDialog.index]?.title ? (
              <div className={styles.referenceDocId}>
                {referenceDialog.references[referenceDialog.index]?.document_id}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {authOpen ? (
        <div className={styles.modalOverlay} role="presentation">
          <button
            className={styles.modalBackdrop}
            type="button"
            aria-label="关闭登录弹窗"
            onPointerDown={closeAuth}
            onTouchStart={closeAuth}
            onClick={closeAuth}
          />
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="登录">
            <button
              className={styles.modalClose}
              type="button"
              aria-label="关闭"
              onClick={closeAuth}
            >
              <svg
                className={styles.iconSvg}
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 6l12 12M18 6 6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            <div className={styles.modalTabs} role="tablist" aria-label="登录方式">
              <button
                className={`${styles.modalTab} ${
                  authMode === "wechat" ? styles.modalTabActive : ""
                }`}
                type="button"
                role="tab"
                aria-selected={authMode === "wechat"}
                onClick={() => {
                  setAuthMode("wechat");
                  setAdminLoginError("");
                }}
              >
                普通用户
              </button>
              <button
                className={`${styles.modalTab} ${
                  authMode === "admin" ? styles.modalTabActive : ""
                }`}
                type="button"
                role="tab"
                aria-selected={authMode === "admin"}
                onClick={() => {
                  setAuthMode("admin");
                  setAdminLoginError("");
                }}
              >
                管理员
              </button>
            </div>

            {authMode === "wechat" ? (
              <>
                <div className={styles.modalTitle}>
                  {userAuthMode === "login" ? "普通用户登录" : "普通用户注册"}
                </div>
                <form
                  className={styles.adminForm}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleUserAuth();
                  }}
                >
                  {userAuthMode === "register" ? (
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>昵称</span>
                      <input
                        className={styles.fieldInput}
                        value={userNickname}
                        onChange={(event) => setUserNickname(event.target.value)}
                        placeholder="请输入昵称"
                      />
                    </label>
                  ) : null}
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>邮箱</span>
                    <input
                      className={styles.fieldInput}
                      value={userEmail}
                      onChange={(event) => setUserEmail(event.target.value)}
                      placeholder="请输入邮箱"
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>密码</span>
                    <div className={styles.inputGroup}>
                      <input
                        className={styles.groupInput}
                        value={userPassword}
                        onChange={(event) => setUserPassword(event.target.value)}
                        placeholder="至少 8 位，例如 StrongPass123"
                        type={userPasswordVisible ? "text" : "password"}
                      />
                      <button
                        className={styles.groupBtn}
                        type="button"
                        aria-label={userPasswordVisible ? "隐藏密码" : "显示密码"}
                        onClick={() => setUserPasswordVisible((value) => !value)}
                      >
                        {userPasswordVisible ? (
                          <svg
                            className={styles.passwordToggleIcon}
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M4.5 12s2.7-6.5 7.5-6.5S19.5 12 19.5 12s-2.7 6.5-7.5 6.5S4.5 12 4.5 12Z"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"
                              stroke="currentColor"
                              strokeWidth="1.8"
                            />
                          </svg>
                        ) : (
                          <svg
                            className={styles.groupBtnIcon}
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M4.5 12s2.7-6.5 7.5-6.5S19.5 12 19.5 12s-2.7 6.5-7.5 6.5S4.5 12 4.5 12Z"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M9.5 9.5 14.5 14.5"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </button>
                    </div>
                  </label>
                  {userAuthError ? (
                    <div className={styles.modalFoot} role="alert">
                      {userAuthError}
                    </div>
                  ) : null}
                  <button
                    className={`${styles.loginBtn} ${
                      canUserSubmit ? styles.loginBtnActive : ""
                    }`}
                    type="submit"
                    disabled={!canUserSubmit}
                  >
                    {userAuthMode === "login" ? "登录" : "注册"}
                  </button>

                  {userAuthMode === "login" ? (
                    <>
                      <div className={styles.oauthDivider} aria-hidden="true">
                        或
                      </div>
                      <button
                        className={styles.oauthBtn}
                        type="button"
                        onClick={() => void handleGoogleAuth()}
                        disabled={googleAuthLoading}
                      >
                        <span className={styles.oauthBtnIcon} aria-hidden="true">
                          G
                        </span>
                        {googleAuthLoading ? "跳转中…" : "使用 Google 登录"}
                      </button>
                    </>
                  ) : null}

                  <div className={styles.modalFoot}>
                    {userAuthMode === "login" ? (
                      <>
                        还没有账号？{" "}
                        <a
                          className={styles.modalLink}
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            setUserAuthError("");
                            setUserAuthMode("register");
                          }}
                        >
                          去注册
                        </a>
                      </>
                    ) : (
                      <>
                        已有账号？{" "}
                        <a
                          className={styles.modalLink}
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            setUserAuthError("");
                            setUserAuthMode("login");
                          }}
                        >
                          去登录
                        </a>
                      </>
                    )}
                  </div>
                </form>
              </>
            ) : (
              <>
                <div className={styles.modalTitle}>管理员登录</div>
                <form
                  className={styles.adminForm}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleAdminLogin();
                  }}
                >
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>邮箱</span>
                    <input
                      className={styles.fieldInput}
                      value={adminUsername}
                      onChange={(event) => setAdminUsername(event.target.value)}
                      placeholder="请输入邮箱"
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>密码</span>
                    <div className={styles.inputGroup}>
                      <input
                        className={styles.groupInput}
                        value={adminPassword}
                        onChange={(event) => setAdminPassword(event.target.value)}
                        placeholder="请输入密码"
                        type={adminPasswordVisible ? "text" : "password"}
                      />
                      <button
                        className={styles.groupBtn}
                        type="button"
                        aria-label={adminPasswordVisible ? "隐藏密码" : "显示密码"}
                        onClick={() => setAdminPasswordVisible((value) => !value)}
                      >
                        {adminPasswordVisible ? (
                          <svg
                            className={styles.groupBtnIcon}
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M4.5 12s2.7-6.5 7.5-6.5S19.5 12 19.5 12s-2.7 6.5-7.5 6.5S4.5 12 4.5 12Z"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"
                              stroke="currentColor"
                              strokeWidth="1.8"
                            />
                          </svg>
                        ) : (
                          <svg
                            className={styles.groupBtnIcon}
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M4.5 12s2.7-6.5 7.5-6.5S19.5 12 19.5 12s-2.7 6.5-7.5 6.5S4.5 12 4.5 12Z"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M9.5 9.5 14.5 14.5"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </button>
                    </div>
                  </label>
                  {adminLoginError ? (
                    <div className={styles.modalFoot} role="alert">
                      {adminLoginError}
                    </div>
                  ) : null}
                  <button
                    className={`${styles.loginBtn} ${
                      canAdminLogin ? styles.loginBtnActive : ""
                    }`}
                    type="submit"
                    disabled={!canAdminLogin}
                  >
                    登录
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      ) : null}

      {userToast ? (
        <div className={styles.toastTop} role="status" aria-live="polite">
          {userToast}
        </div>
      ) : null}

    </div>
  );
}
