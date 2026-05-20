"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import styles from "./page.module.css";
import { clearLocalApiCache, fetchWithUserAutoRefresh } from "@/lib/clientAuth";

type ThinkingMode = "fast" | "deep";
type ModelId = string;
type AuthMode = "wechat" | "admin";
type ReasoningStepStatus = "pending" | "active" | "done" | "error";
type ReasoningStep = {
  id: string;
  title: string;
  detail?: string;
  status: ReasoningStepStatus;
};
type AnswerReference = {
  document_id: string;
  title: string;
  snippet?: string;
  preview_url?: string;
};
type ChatMessage = {
  id: string;
  sender: "user" | "ai";
  content: string;
  references?: AnswerReference[];
  reasoningSteps?: ReasoningStep[];
};
type KnowledgeBase = {
  id: string;
  name: string;
  description?: string;
  scope?: string;
  status?: string;
};
type LlmModelOption = {
  id: string;
  name: string;
  description: string;
  isDefault?: boolean;
};
type ConversationListItem = {
  id: string;
  title: string;
  status: string;
  last_message_at: string | null;
  updated_at: string;
};
const REFERENCE_CACHE_VERSION = "v2";
const ANSWER_EVENT_NAMES = new Set([
  "",
  "token",
  "delta",
  "answer",
  "answer_delta",
  "content",
  "message",
  "message_delta",
  "response",
  "response_delta",
]);
const REFERENCE_EVENT_NAMES = new Set([
  "citation",
  "citations",
  "retrieval",
  "retrieved",
  "search",
  "search_result",
  "search_results",
  "document",
  "documents",
  "file",
  "file_preview",
]);
const PROGRESS_EVENT_LABELS: Record<string, string> = {
  queued: "排队中",
  started: "开始处理",
  query_rewrite: "改写问题",
  query_rewritten: "改写问题",
  question_decomposition: "拆解问题",
  query_decomposition: "拆解问题",
  decomposition: "拆解问题",
  plan: "规划回答路径",
  planning: "规划回答路径",
  sub_question: "处理子问题",
  sub_question_start: "处理子问题",
  sub_question_done: "子问题完成",
  hop_start: "开始多跳检索",
  hop_done: "完成一轮检索",
  retrieval: "检索资料",
  retrieved: "检索完成",
  search: "搜索资料",
  search_result: "搜索结果",
  search_results: "搜索结果",
  rerank: "筛选资料",
  reranking: "筛选资料",
  citation: "整理引用",
  citations: "整理引用",
  answer_start: "生成回答",
  generation_start: "生成回答",
  message_end: "回答完成",
  answer_end: "回答完成",
  stop: "回答完成",
  cancel_requested: "正在取消",
  cancelled: "已取消",
};
const FALLBACK_LLM_MODEL: LlmModelOption = {
  id: "deepseek",
  name: "DeepSeek",
  description: "通用逻辑推理",
  isDefault: true,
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

function stripMarkdownSyntax(content: string) {
  return content
    .replace(/\r\n/g, "\n")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s{0,3}(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^[-=]{2,}\s*$/gm, "")
    .trim();
}

function pickString(...candidates: unknown[]) {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}

function pickLongestString(...candidates: unknown[]) {
  let longest = "";
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const normalized = candidate.trim();
    if (!normalized) continue;
    if (normalized.length > longest.length) longest = normalized;
  }
  return longest;
}

function normalizePreviewUrl(value: unknown) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")) return trimmed;
  return "";
}

function pickArrayField(record: Record<string, unknown> | null, keys: string[]) {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) return value;
  }
  return null;
}

function normalizeReference(value: unknown): AnswerReference | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    return { document_id: trimmed, title: trimmed };
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const nestedDoc =
    record.document && typeof record.document === "object"
      ? (record.document as Record<string, unknown>)
      : record.doc && typeof record.doc === "object"
        ? (record.doc as Record<string, unknown>)
        : record.source && typeof record.source === "object"
          ? (record.source as Record<string, unknown>)
          : null;

  const documentId = pickString(
    record.document_id,
    record.documentID,
    record.documentId,
    record.doc_id,
    record.docId,
    record.source_id,
    record.sourceId,
    record.id,
    nestedDoc?.document_id,
    nestedDoc?.documentID,
    nestedDoc?.documentId,
    nestedDoc?.doc_id,
    nestedDoc?.docId,
    nestedDoc?.source_id,
    nestedDoc?.sourceId,
    nestedDoc?.id
  );
  const rawTitle = pickString(
    record.title,
    record.document_title,
    record.documentTitle,
    record.name,
    record.filename,
    record.file_name,
    record.fileName,
    nestedDoc?.title,
    nestedDoc?.document_title,
    nestedDoc?.documentTitle,
    nestedDoc?.name,
    nestedDoc?.filename,
    nestedDoc?.file_name,
    nestedDoc?.fileName
  );
  const snippet = pickLongestString(
    record.snippet,
    record.content,
    record.text,
    record.page_content,
    record.pageContent,
    record.chunk_content,
    record.chunkContent,
    record.chunk,
    record.excerpt,
    nestedDoc?.snippet,
    nestedDoc?.content,
    nestedDoc?.text,
    nestedDoc?.page_content,
    nestedDoc?.pageContent,
    nestedDoc?.chunk_content,
    nestedDoc?.chunkContent,
    nestedDoc?.chunk,
    nestedDoc?.excerpt
  );
  const previewUrl = normalizePreviewUrl(
    pickString(
      record.preview_url,
      record.previewUrl,
      record.file_url,
      record.fileUrl,
      record.view_url,
      record.viewUrl,
      record.download_url,
      record.downloadUrl,
      record.url,
      nestedDoc?.preview_url,
      nestedDoc?.previewUrl,
      nestedDoc?.file_url,
      nestedDoc?.fileUrl,
      nestedDoc?.view_url,
      nestedDoc?.viewUrl,
      nestedDoc?.download_url,
      nestedDoc?.downloadUrl,
      nestedDoc?.url
    )
  );
  if (!documentId && !rawTitle && !snippet && !previewUrl) return null;
  const title =
    rawTitle
      ? rawTitle
      : documentId || "参考资料";
  return {
    document_id: documentId,
    title,
    snippet: snippet ? stripMarkdownSyntax(snippet) : "",
    preview_url: previewUrl || undefined,
  };
}

function normalizeReferences(value: unknown): AnswerReference[] {
  const record = getRecord(value);
  const arr = Array.isArray(value)
    ? value
    : pickArrayField(record, [
        "items",
        "references",
        "documents",
        "citations",
        "sources",
        "results",
      ]) ?? [];
  if (!Array.isArray(arr) || arr.length === 0) return [];
  const refsByIdentity = new Map<string, AnswerReference>();
  arr.forEach((item) => {
    const ref = normalizeReference(item);
    if (!ref) return;
    const key = `${ref.document_id}|${ref.title}`;
    const existing = refsByIdentity.get(key);
    if (!existing) {
      refsByIdentity.set(key, ref);
      return;
    }
    const currentSnippet = ref.snippet ?? "";
    const existingSnippet = existing.snippet ?? "";
    const mergedRef = {
      ...existing,
      snippet: currentSnippet.length > existingSnippet.length ? currentSnippet : existing.snippet,
      preview_url: existing.preview_url || ref.preview_url,
    };
    refsByIdentity.set(key, mergedRef);
  });
  return Array.from(refsByIdentity.values());
}

function normalizeReasoningSteps(value: unknown): ReasoningStep[] {
  const record = getRecord(value);
  const source = Array.isArray(value)
    ? value
    : pickArrayField(record, ["steps", "events"]) ?? [];
  return source
    .map((item, index) => {
      const record = getRecord(item);
      if (typeof item === "string") {
        const title = item.trim();
        return title
          ? {
              id: `reasoning_${index}`,
              title,
              status: "done" as ReasoningStepStatus,
            }
          : null;
      }
      if (!record) return null;
      const eventName = pickString(record.event, record.eventName, record.type).toLowerCase();
      const title =
        pickString(record.title, record.label, record.name) ||
        (eventName ? PROGRESS_EVENT_LABELS[eventName] : "") ||
        "处理进度";
      const statusRaw = pickString(record.status).toLowerCase();
      const status: ReasoningStepStatus =
        statusRaw === "active" ||
        statusRaw === "pending" ||
        statusRaw === "done" ||
        statusRaw === "error"
          ? statusRaw
          : inferStepStatus(eventName);
      return {
        id: pickString(record.id) || `reasoning_${index}`,
        title,
        detail: stripMarkdownSyntax(pickString(record.detail, record.message, record.text, record.content)),
        status,
      };
    })
    .filter((item): item is ReasoningStep => !!item && !!item.title);
}

function mapConversationMessages(
  items: Array<Record<string, unknown>>,
  conversationId: string
): ChatMessage[] {
  const refCachePrefix = `expert_refs:${REFERENCE_CACHE_VERSION}:${conversationId}:`;

  const getCachedRefs = (seqNo: number): AnswerReference[] => {
    try {
      const raw = window.sessionStorage.getItem(`${refCachePrefix}${seqNo}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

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
      const seqNo =
        typeof it.sequence_no === "number"
          ? it.sequence_no
          : typeof it.sequence_no === "string"
            ? Number(it.sequence_no) || 0
            : 0;
      const apiReferences = normalizeReferences(
        it.references ??
          (typeof it.answer_log === "object" && it.answer_log
            ? (it.answer_log as Record<string, unknown>).references
            : undefined)
      );
      const answerLog =
        typeof it.answer_log === "object" && it.answer_log
          ? (it.answer_log as Record<string, unknown>)
          : null;
      const reasoningSteps = normalizeReasoningSteps(
        it.reasoningSteps ??
          it.reasoning_steps ??
          it.multiHopSteps ??
          it.multi_hop_steps ??
          answerLog?.reasoningSteps ??
          answerLog?.reasoning_steps ??
          answerLog?.multiHopSteps ??
          answerLog?.multi_hop_steps ??
          answerLog?.events
      );
      // 合并 API 返回的引用和本地缓存的引用
      const cachedRefs = sender === "ai" && seqNo > 0 ? getCachedRefs(seqNo) : [];
      const references =
        cachedRefs.length > 0
          ? normalizeReferences([...apiReferences, ...cachedRefs])
          : apiReferences;
      if (sender === "ai" && references.length > 0) {
        console.log(
          `[mapMessages] AI消息 seq=${seqNo} 有 ${references.length} 篇引用 (API:${apiReferences.length}, 缓存:${cachedRefs.length})`
        );
      }
      return { id: mid, sender, content, references, reasoningSteps };
    })
    .filter((m) => !!m.content || (m.reasoningSteps?.length ?? 0) > 0);
}

function saveMessageReferences(
  conversationId: string,
  sequenceNo: number,
  refs: AnswerReference[]
) {
  if (refs.length === 0) return;
  try {
    window.sessionStorage.setItem(
      `expert_refs:${REFERENCE_CACHE_VERSION}:${conversationId}:${sequenceNo}`,
      JSON.stringify(refs)
    );
  } catch {
    // sessionStorage 可能已满，忽略
  }
}

async function fetchConversationMessages(id: string) {
  const response = await fetchWithUserAutoRefresh(
    `/api/v1/chat/sessions/${encodeURIComponent(id)}/messages`,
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
  return mapConversationMessages(items, id);
}

function extractStreamContent(payload: unknown) {
  const obj = getRecord(payload);
  if (!obj) return typeof payload === "string" ? payload : "";
  const dataObj = getDataRecord(payload);
  const answerObj =
    getRecord(dataObj?.answer) ??
    getRecord(obj.answer);
  const choices = dataObj && Array.isArray(dataObj.choices)
    ? (dataObj.choices as unknown[])
    : Array.isArray(obj.choices)
      ? (obj.choices as unknown[])
      : null;
  const deltaObj =
    dataObj && typeof dataObj.delta === "object"
      ? (dataObj.delta as Record<string, unknown>)
      : null;
  const firstChoice = choices ? getRecord(choices[0]) : null;
  const choiceDelta = getRecord(firstChoice?.delta);
  const choiceMessage = getRecord(firstChoice?.message);

  return (
    (answerObj && typeof answerObj.content === "string"
      ? (answerObj.content as string)
      : null) ??
    (typeof obj.content === "string" ? (obj.content as string) : null) ??
    (typeof obj.text === "string" ? (obj.text as string) : null) ??
    (typeof obj.delta === "string" ? (obj.delta as string) : null) ??
    (dataObj && typeof dataObj.content === "string"
      ? (dataObj.content as string)
      : null) ??
    (dataObj && typeof dataObj.text === "string"
      ? (dataObj.text as string)
      : null) ??
    (dataObj && typeof dataObj.delta === "string"
      ? (dataObj.delta as string)
      : null) ??
    (deltaObj && typeof deltaObj.content === "string"
      ? (deltaObj.content as string)
      : null) ??
    (choiceDelta && typeof choiceDelta.content === "string"
      ? (choiceDelta.content as string)
      : null) ??
    (choiceMessage && typeof choiceMessage.content === "string"
      ? (choiceMessage.content as string)
      : null) ??
    (firstChoice && typeof firstChoice.text === "string"
      ? (firstChoice.text as string)
      : null) ??
    ""
  );
}

function extractReferences(payload: unknown) {
  const obj = getRecord(payload);
  if (!obj) return [];
  const dataObj = getDataRecord(payload);
  const answerObj =
    getRecord(dataObj?.answer) ??
    getRecord(obj.answer);
  const answerLog =
    getRecord(dataObj?.answer_log) ??
    getRecord(obj.answer_log);

  // 尝试所有可能的引用位置
  const raw = answerObj?.references ??
    dataObj?.references ??
    obj.references ??
    answerLog?.references ??
    dataObj?.documents ??
    obj.documents ??
    dataObj?.sources ??
    obj.sources ??
    dataObj?.results ??
    obj.results ??
    dataObj?.citations ??
    obj.citations ??
    answerLog?.citations;

  if (raw && (!Array.isArray(raw) || (Array.isArray(raw) && raw.length > 0))) {
    if (typeof window !== "undefined") {
      console.log("[extractReferences] 找到引用:", JSON.stringify(raw).slice(0, 200));
    }
  }

  return normalizeReferences(raw);
}

function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function getDataRecord(value: unknown) {
  const record = getRecord(value);
  const data = record?.data;
  return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
}

function isProgressEvent(eventName: string) {
  return !!eventName && eventName in PROGRESS_EVENT_LABELS;
}

function isReferenceEvent(eventName: string) {
  return REFERENCE_EVENT_NAMES.has(eventName);
}

function isAnswerEvent(eventName: string) {
  return ANSWER_EVENT_NAMES.has(eventName);
}

function summarizeQuestions(value: unknown) {
  if (!Array.isArray(value)) return "";
  const questions = value
    .map((item) => {
      if (typeof item === "string") return item.trim();
      const record = getRecord(item);
      return pickString(record?.question, record?.query, record?.title, record?.content);
    })
    .filter(Boolean)
    .slice(0, 3);
  if (questions.length === 0) return "";
  return questions.join(" / ");
}

function extractProgressDetail(eventName: string, payload: unknown) {
  if (typeof payload === "string") return stripMarkdownSyntax(payload);
  const record = getRecord(payload);
  const data = getDataRecord(payload);
  const questions = summarizeQuestions(
    record?.questions ??
      record?.subQuestions ??
      record?.sub_questions ??
      data?.questions ??
      data?.subQuestions ??
      data?.sub_questions
  );
  if (questions) return questions;

  const refs = extractReferences(payload);
  if ((eventName === "retrieval" || eventName === "retrieved" || eventName.startsWith("search")) && refs.length > 0) {
    return `检索到 ${refs.length} 篇相关资料`;
  }

  return stripMarkdownSyntax(
    pickString(
      record?.question,
      record?.query,
      record?.sub_question,
      record?.subQuestion,
      record?.title,
      record?.message,
      record?.detail,
      record?.text,
      record?.content,
      data?.question,
      data?.query,
      data?.sub_question,
      data?.subQuestion,
      data?.title,
      data?.message,
      data?.detail,
      data?.text,
      data?.content
    )
  );
}

function inferStepStatus(eventName: string): ReasoningStepStatus {
  if (eventName === "error") return "error";
  if (
    eventName.includes("done") ||
    eventName.includes("end") ||
    eventName.includes("complete") ||
    eventName === "retrieved" ||
    eventName === "stop" ||
    eventName === "cancelled"
  ) {
    return "done";
  }
  if (eventName === "queued") return "pending";
  return "active";
}

function buildReasoningStep(
  eventName: string,
  payload: unknown
): Omit<ReasoningStep, "id"> | null {
  if (!isProgressEvent(eventName)) return null;
  return {
    title: PROGRESS_EVENT_LABELS[eventName] ?? "处理进度",
    detail: extractProgressDetail(eventName, payload),
    status: inferStepStatus(eventName),
  };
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

function titleizeModelId(id: string) {
  const raw = id.trim();
  if (!raw) return "未知模型";
  const normalized = raw.toLowerCase();
  if (normalized.includes("deepseek")) return "DeepSeek";
  if (normalized.includes("gpt")) return raw.toUpperCase().replace(/-/g, " ");
  if (normalized.includes("qwen")) return "Qwen";
  if (normalized.includes("glm")) return raw.toUpperCase().replace(/-/g, " ");
  return raw
    .split(/[-_:\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function normalizeLlmModel(item: unknown): LlmModelOption | null {
  if (typeof item === "string") {
    const id = item.trim();
    if (!id) return null;
    return { id, name: titleizeModelId(id), description: "可用模型" };
  }

  const record = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
  if (!record) return null;
  const id =
    (typeof record.id === "string" && record.id.trim()) ||
    (typeof record.model === "string" && record.model.trim()) ||
    (typeof record.name === "string" && record.name.trim()) ||
    "";
  if (!id) return null;

  const name =
    (typeof record.displayName === "string" && record.displayName.trim()) ||
    (typeof record.display_name === "string" && record.display_name.trim()) ||
    (typeof record.label === "string" && record.label.trim()) ||
    (typeof record.name === "string" && record.name.trim()) ||
    titleizeModelId(id);
  const description =
    (typeof record.description === "string" && record.description.trim()) ||
    (typeof record.provider === "string" && record.provider.trim()) ||
    (typeof record.type === "string" && record.type.trim()) ||
    (record.isDefault || record.default ? "默认模型" : "可用模型");

  return {
    id,
    name,
    description,
    isDefault: record.isDefault === true || record.default === true,
  };
}

function normalizeLlmModels(payload: unknown) {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const data =
    record && record.data && typeof record.data === "object"
      ? (record.data as Record<string, unknown>)
      : null;
  const source =
    (record && Array.isArray(record.models) ? record.models : null) ??
    (record && Array.isArray(record.items) ? record.items : null) ??
    (data && Array.isArray(data.models) ? data.models : null) ??
    (data && Array.isArray(data.items) ? data.items : null) ??
    (Array.isArray(payload) ? payload : []);

  const byId = new Map<string, LlmModelOption>();
  source.forEach((item) => {
    const model = normalizeLlmModel(item);
    if (model) byId.set(model.id, model);
  });
  const models = Array.from(byId.values());
  return models.length > 0 ? models : [FALLBACK_LLM_MODEL];
}

function readTaskInfo(payload: unknown) {
  const record =
    payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const data =
    record && record.data && typeof record.data === "object"
      ? (record.data as Record<string, unknown>)
      : null;
  const taskId =
    (typeof record?.taskId === "string" && record.taskId) ||
    (typeof record?.task_id === "string" && record.task_id) ||
    (typeof data?.taskId === "string" && data.taskId) ||
    (typeof data?.task_id === "string" && data.task_id) ||
    "";
  const status =
    (typeof record?.status === "string" && record.status) ||
    (typeof data?.status === "string" && data.status) ||
    "";
  const code =
    record && (typeof record.code === "number" || typeof record.code === "string")
      ? record.code
      : undefined;
  const message = typeof record?.message === "string" ? record.message : "";
  const requestId = typeof record?.request_id === "string" ? record.request_id : "";

  return { taskId, status, code, message, requestId };
}

const ARCHIVE_FEATURE_ENABLED = false;
const CONVERSATION_ACTIONS_ENABLED = true;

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
  const [model, setModel] = useState<ModelId>("");
  const [llmModels, setLlmModels] = useState<LlmModelOption[]>([FALLBACK_LLM_MODEL]);
  const [llmLoading, setLlmLoading] = useState(false);
  const [llmError, setLlmError] = useState("");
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

  // 菜单打开时，让祖先 sidebar 的 overflow 变为 visible
  useEffect(() => {
    if (!avatarMenuOpen) return;
    const sidebar = avatarWrapRef.current?.closest(`.${styles.sidebar}`) as HTMLElement | null;
    if (!sidebar) return;
    sidebar.style.overflow = "visible";
    return () => {
      sidebar.style.overflow = "";
    };
  }, [avatarMenuOpen]);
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
  const selectedModel = llmModels.find((item) => item.id === model) ?? null;
  const dsLabel = selectedModel
    ? `${selectedModel.name} ${thinkingMode === "deep" ? "深度" : "快速"}`
    : "模型选择";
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
  const [activeChatTaskId, setActiveChatTaskId] = useState("");
  const [convOpen, setConvOpen] = useState(false);
  const [convLoading, setConvLoading] = useState(false);
  const [convError, setConvError] = useState("");
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [pinnedConversationIds, setPinnedConversationIds] = useState<string[]>([]);
  const [conversationActionMenuId, setConversationActionMenuId] = useState("");
  const [conversationActionMenuStyle, setConversationActionMenuStyle] = useState<
    Record<string, string | number>
  >({});
  const [conversationActionBusyId, setConversationActionBusyId] = useState("");
  const [renamingConversationId, setRenamingConversationId] = useState("");
  const [renameConversationDraft, setRenameConversationDraft] = useState("");
  const [chatSidebarOpen, setChatSidebarOpen] = useState(true);
  const [chatSidebarQuery, setChatSidebarQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveQuery, setArchiveQuery] = useState("");
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const [archivedConversations, setArchivedConversations] = useState<ConversationListItem[]>([]);
  const [recentOpen, setRecentOpen] = useState(true);
  const [kbOpen, setKbOpen] = useState(false);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbError, setKbError] = useState("");
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [selectedKnowledgeBase, setSelectedKnowledgeBase] =
    useState<KnowledgeBase | null>(null);
  const [billingPlanLabel, setBillingPlanLabel] = useState("");
  const [referenceDialog, setReferenceDialog] = useState<{
    references: AnswerReference[];
    index: number;
  } | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatCancelRequestedRef = useRef(false);

  const chatActive = messages.length > 0 || chatSending;
  const orderedConversations = useMemo(() => {
    if (pinnedConversationIds.length === 0) return conversations;
    const orderMap = new Map<string, number>();
    pinnedConversationIds.forEach((id, index) => orderMap.set(id, index));
    const pinned = conversations
      .filter((c) => orderMap.has(c.id))
      .sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
    const normal = conversations.filter((c) => !orderMap.has(c.id));
    return [...pinned, ...normal];
  }, [conversations, pinnedConversationIds]);
  const visibleConversations = useMemo(() => {
    const q = chatSidebarQuery.trim().toLowerCase();
    if (!q) return orderedConversations;
    return orderedConversations.filter((c) => (c.title || "").toLowerCase().includes(q));
  }, [chatSidebarQuery, orderedConversations]);

  const searchFilteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orderedConversations;
    return orderedConversations.filter((c) => (c.title || "").toLowerCase().includes(q));
  }, [searchQuery, orderedConversations]);
  const archiveFilteredConversations = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    if (!q) return archivedConversations;
    return archivedConversations.filter((c) => (c.title || "").toLowerCase().includes(q));
  }, [archiveQuery, archivedConversations]);

  const searchGroupedConversations = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterdayStart = new Date(todayStart.getTime() - 86400000);
    const thirtyDaysAgo = new Date(todayStart.getTime() - 30 * 86400000);

    const groups: { label: string; items: typeof conversations }[] = [
      { label: "今天", items: [] },
      { label: "昨天", items: [] },
      { label: "前 30 天", items: [] },
    ];

    for (const c of searchFilteredConversations) {
      const dateStr = c.last_message_at ?? c.updated_at ?? "";
      const date = new Date(dateStr);
      if (Number.isNaN(date.getTime())) {
        groups[2].items.push(c);
      } else if (date >= todayStart) {
        groups[0].items.push(c);
      } else if (date >= yesterdayStart) {
        groups[1].items.push(c);
      } else if (date >= thirtyDaysAgo) {
        groups[2].items.push(c);
      }
    }

    return groups.filter((g) => g.items.length > 0);
  }, [searchFilteredConversations]);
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
    if (typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 860px)").matches) setChatSidebarOpen(false);
  }, []);

  const chatSidebarSearchRef = useRef<HTMLInputElement | null>(null);

  const startNewChat = useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setChatError("");
    setPrompt("");
    closeConversations();
  }, [closeConversations]);

  const maybeCloseChatSidebarOnMobile = useCallback(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(max-width: 860px)").matches) setChatSidebarOpen(false);
  }, []);

  const toggleConversationActionMenu = useCallback(
    (id: string, trigger: HTMLButtonElement) => {
      setConversationActionMenuId((prev) => {
        if (prev === id) return "";
        const rect = trigger.getBoundingClientRect();
        const sidebarRect = trigger.closest("aside")?.getBoundingClientRect();
	        const menuWidth = 150;
	        const menuHeight = 44 * 3;
        const edge = 8;
        let left = (sidebarRect?.right ?? rect.right) + 10;
        if (left + menuWidth > window.innerWidth - edge) {
          left = rect.left - menuWidth - 10;
        }
        const top = Math.min(
          Math.max(edge, rect.top - 2),
          window.innerHeight - menuHeight - edge
        );
        setConversationActionMenuStyle({
          left: `${Math.max(edge, left)}px`,
          top: `${top}px`,
        });
        return id;
      });
    },
    []
	  );

	  const startRenameConversation = (id: string) => {
	    const item = conversations.find((conversation) => conversation.id === id);
	    if (!item) return;
	    setRenamingConversationId(id);
	    setRenameConversationDraft(item.title);
	    setConversationActionMenuId("");
	  };

	  const cancelRenameConversation = () => {
	    setRenamingConversationId("");
	    setRenameConversationDraft("");
	  };

	  const submitRenameConversation = () => {
	    const title = renameConversationDraft.trim();
	    if (!renamingConversationId || !title) {
	      cancelRenameConversation();
	      return;
	    }
	    setConversations((prev) =>
	      prev.map((item) =>
	        item.id === renamingConversationId
	          ? { ...item, title, updated_at: new Date().toISOString() }
	          : item
	      )
	    );
	    setRenamingConversationId("");
	    setRenameConversationDraft("");
	    setUserToast("已重命名对话（本地预览）");
	  };

	  const togglePinConversationLocal = (id: string) => {
	    if (!id) return;
	    setPinnedConversationIds((prev) => {
	      if (prev.includes(id)) return prev.filter((item) => item !== id);
	      return [id, ...prev];
	    });
	    setConversationActionMenuId("");
	    setUserToast(pinnedConversationIds.includes(id) ? "已取消置顶（本地预览）" : "已置顶对话（本地预览）");
	  };

	  const deleteConversationLocal = (id: string) => {
	    if (!id) return;
	    if (!window.confirm("确认删除这个对话吗？当前仅从前端列表移除。")) return;
	    setConversations((prev) => prev.filter((item) => item.id !== id));
	    setArchivedConversations((prev) => prev.filter((item) => item.id !== id));
	    setPinnedConversationIds((prev) => prev.filter((item) => item !== id));
	    setConversationActionMenuId("");
	    if (conversationId === id) {
	      setConversationId(null);
	      setMessages([]);
	    }
	    setUserToast("已删除对话（本地预览）");
	  };

	  const openChatSidebarAnd = useCallback(
    (afterOpen?: () => void) => {
      setChatSidebarOpen(true);
      window.setTimeout(() => afterOpen?.(), 0);
    },
    []
  );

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
    setDisplayName("用户");
    setBillingPlanLabel("");
    setAvatarMenuOpen(false);
    setConversationId(null);
    setMessages([]);
    setChatError("");
    setChatSending(false);
    setArchiveOpen(false);
    setArchiveQuery("");
    setArchiveError("");
    setArchivedConversations([]);
    closeConversations();
    closeKnowledgeBases();
    closeAuth();
    setDsOpen(false);
    const url = "/api/v1/auth/logout";
    fetch(url, { method: "POST" }).catch(() => {});
    clearLocalApiCache();
    router.refresh();
  }, [closeAuth, closeConversations, closeKnowledgeBases, isAdmin, router]);

  useEffect(() => {
    if (!isLoggedIn) {
      setBillingPlanLabel("");
      return;
    }
    if (isAdmin) {
      setBillingPlanLabel("Admin");
      return;
    }
    // 当前版本仅保留对话与文档上传能力，暂不请求订阅/账单接口
    setBillingPlanLabel("User");
  }, [isLoggedIn, isAdmin]);

  useEffect(() => {
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [messages, chatSending]);

  const ensureConversation = async (firstMessage: string) => {
    if (conversationId) return conversationId;
    const title = firstMessage.slice(0, 18);
    const response = await fetchWithUserAutoRefresh("/api/v1/chat/sessions", {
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

    const initialMsgCount = messages.length;

    const localUserId = `local_user_${Date.now()}`;
    setMessages((prev) => [...prev, { id: localUserId, sender: "user", content: text }]);
    chatCancelRequestedRef.current = false;
    const abortController = new AbortController();
    chatAbortRef.current = abortController;

    try {
      const convId = await ensureConversation(text);
      const knowledgeBaseIds = selectedKnowledgeBase?.id
        ? [selectedKnowledgeBase.id]
        : [];
      setSelectedKnowledgeBase(null);
      setKbOpen(false);
      const chatPayload = {
        sessionId: convId,
        question: text,
        knowledgeBaseIds: knowledgeBaseIds.length > 0 ? knowledgeBaseIds : undefined,
        llmModel: model || undefined,
        queryRewrite: thinkingMode === "deep",
      };
      // 新版异步任务流：先创建 task，再订阅 task events
      const aiId = `local_ai_${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: aiId,
          sender: "ai",
          content: "",
          reasoningSteps: [
            {
              id: `${aiId}_prepare`,
              title: "准备处理",
              detail: thinkingMode === "deep" ? "将尝试拆解复杂问题并检索资料" : "",
              status: "active",
            },
          ],
        },
      ]);

      const taskResponse = await fetchWithUserAutoRefresh(
        "/api/v1/chat/tasks",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(chatPayload),
          signal: abortController.signal,
        }
      );
      const taskJson = (await taskResponse.json().catch(() => null)) as unknown;
      const taskInfo = readTaskInfo(taskJson);
      if (
        !taskResponse.ok ||
        (taskInfo.code !== undefined && taskInfo.code !== 0 && taskInfo.code !== "0") ||
        !taskInfo.taskId
      ) {
        const rid = taskInfo.requestId ? `（req ${taskInfo.requestId}）` : "";
        setChatError(`${taskInfo.message || "创建任务失败"}${rid}`);
        setMessages((prev) => prev.filter((m) => m.id !== aiId));
        return;
      }

      setActiveChatTaskId(taskInfo.taskId);
      const streamResponse = await fetchWithUserAutoRefresh(
        `/api/v1/chat/tasks/${encodeURIComponent(taskInfo.taskId)}/events`,
        {
          method: "GET",
          headers: { Accept: "text/event-stream" },
          cache: "no-store",
          signal: abortController.signal,
        }
      );

      console.log("[sendChat] events 订阅状态:", streamResponse);

      if (streamResponse.ok && streamResponse.body) {
        const reader = streamResponse.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let done = false;
        let aggregated = "";
        let streamReferences: AnswerReference[] = [];
        let stepSeq = 0;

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
          console.log("[applyReferences] 当前引用总数:", merged.length);
          setMessages((prev) => {
            const index = prev.findIndex((m) => m.id === aiId);
            if (index < 0) return prev;
            const next = prev.slice();
            next[index] = { ...next[index], references: merged };
            return next;
          });
        };

        const applyReasoningStep = (step: Omit<ReasoningStep, "id"> | null) => {
          if (!step) return;
          const nextStep: ReasoningStep = {
            ...step,
            id: `${aiId}_step_${++stepSeq}`,
          };
          setMessages((prev) => {
            const index = prev.findIndex((m) => m.id === aiId);
            if (index < 0) return prev;
            const next = prev.slice();
            const currentSteps = next[index].reasoningSteps ?? [];
            const stepKey = `${nextStep.title}|${nextStep.detail ?? ""}`;
            const existingIndex = currentSteps.findIndex(
              (item) => `${item.title}|${item.detail ?? ""}` === stepKey
            );
            const closedSteps = currentSteps.map((item) =>
              item.status === "active" && nextStep.status !== "pending"
                ? { ...item, status: "done" as ReasoningStepStatus }
                : item
            );
            const reasoningSteps =
              existingIndex >= 0
                ? closedSteps.map((item, itemIndex) =>
                    itemIndex === existingIndex ? { ...item, ...nextStep, id: item.id } : item
                  )
                : [...closedSteps, nextStep].slice(-8);
            next[index] = { ...next[index], reasoningSteps };
            return next;
          });
        };

        const finishReasoningSteps = () => {
          setMessages((prev) => {
            const index = prev.findIndex((m) => m.id === aiId);
            if (index < 0) return prev;
            const next = prev.slice();
            const reasoningSteps = (next[index].reasoningSteps ?? []).map((item) =>
              item.status === "active" || item.status === "pending"
                ? { ...item, status: "done" as ReasoningStepStatus }
                : item
            );
            next[index] = { ...next[index], reasoningSteps };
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
            finishReasoningSteps();
            return;
          }
          if (eventName === "stop" || eventName === "cancelled") {
            applyReasoningStep(buildReasoningStep(eventName, null));
            done = true;
            finishReasoningSteps();
            return;
          }
          if (eventName === "error" && !data) {
            throw new Error("发送失败");
          }

          let payload: unknown = null;
          try {
            payload = JSON.parse(data);
          } catch {
            if (eventName === "error") throw new Error(data || "发送失败");
            const progressStep = buildReasoningStep(eventName, data);
            if (progressStep) {
              applyReasoningStep(progressStep);
              return;
            }
            if (isAnswerEvent(eventName) && !isReferenceEvent(eventName)) await applyDelta(data);
            return;
          }

          const obj = getRecord(payload) ?? {};
          if (eventName === "error") {
            const errorMessage =
              typeof obj.message === "string" ? obj.message : "发送失败";
            throw new Error(errorMessage);
          }
          if (eventName === "citation") {
            const refs = extractReferences(payload);
            const ref = refs.length > 0 ? null : normalizeReference(payload);
            if (refs.length > 0 || ref) {
              console.log("[citation] 收到引用:", JSON.stringify(ref ?? refs[0]).slice(0, 200));
              applyReferences(refs.length > 0 ? refs : [ref as AnswerReference]);
            } else {
              console.log("[citation] 无法解析引用:", JSON.stringify(payload).slice(0, 200));
            }
            applyReasoningStep(buildReasoningStep(eventName, payload));
            return;
          }
          const code = typeof obj.code === "number" ? obj.code : 0;
          const message = typeof obj.message === "string" ? obj.message : "";
          const requestId = typeof obj.request_id === "string" ? obj.request_id : "";
          if (code && code !== 0) {
            const rid = requestId ? `（req ${requestId}）` : "";
            throw new Error(`${message || "发送失败"}${rid}`);
          }

          const nextRefs = extractReferences(payload);
          applyReferences(nextRefs);
          applyReasoningStep(buildReasoningStep(eventName, payload));
          if (isReferenceEvent(eventName) || isProgressEvent(eventName)) return;
          if (isAnswerEvent(eventName)) await applyDelta(extractStreamContent(payload));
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
        finishReasoningSteps();

        // 保存 stream 中收集的参考资料到 sessionStorage
        if (streamReferences.length > 0) {
          console.log("[stream完成] 保存引用到缓存, 数量:", streamReferences.length);
          saveMessageReferences(convId, initialMsgCount + 2, streamReferences);
        } else {
          console.log("[stream完成] 未收到任何引用资料");
        }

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

      const json = (await streamResponse.json().catch(() => null)) as
        | { code?: number | string; message?: string; request_id?: string }
        | null;
      const rid = json?.request_id ? `（req ${json.request_id}）` : "";
      setChatError(`${json?.message || "发送失败"}${rid}`);
      setMessages((prev) => prev.filter((m) => m.id !== aiId));
    } catch (e) {
      if (chatCancelRequestedRef.current || (e as Error)?.name === "AbortError") {
        return;
      }
      setChatError((e as Error)?.message || "网络错误，请稍后重试");
    } finally {
      chatAbortRef.current = null;
      chatCancelRequestedRef.current = false;
      setActiveChatTaskId("");
      setChatSending(false);
    }
  };

  const cancelChat = () => {
    const taskId = activeChatTaskId;
    chatCancelRequestedRef.current = true;
    if (taskId) {
      void fetchWithUserAutoRefresh(`/api/v1/chat/tasks/${encodeURIComponent(taskId)}/cancel`, {
        method: "POST",
      });
    }
    chatAbortRef.current?.abort();
  };

  const handleGoogleAuth = async () => {
    setUserAuthError("当前后端接口未开放 Google 登录");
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
      userAuthMode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register";
    const payload =
      userAuthMode === "login"
        ? { email: userEmailTrim, password: userPasswordTrim }
        : {
            email: userEmailTrim,
            password: userPasswordTrim,
            name: userNicknameTrim || userEmailTrim.split("@")[0] || "user",
          };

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
      document.cookie = "ima_admin_auth=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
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
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: adminUsername, password: adminPassword, admin: true }),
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
      document.cookie = "ima_admin_auth=1; path=/; SameSite=Lax";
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
      if (!target) return;
      if (avatarWrapRef.current?.contains(target)) return;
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
      const response = await fetchWithUserAutoRefresh("/api/v1/chat/sessions", {
        method: "GET",
      });
      if (response.status === 401 || response.status === 403) {
        setConvError("登录已过期，请重新登录");
        handleLogout();
        return;
      }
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

  const loadArchivedConversations = async () => {
    if (!ARCHIVE_FEATURE_ENABLED) {
      setArchiveError("当前后端版本暂不支持归档功能");
      setArchivedConversations([]);
      return;
    }
    if (!isLoggedIn) return;
    if (archiveLoading) return;
    setArchiveLoading(true);
    setArchiveError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/v1/chat/sessions?status=archived", {
        method: "GET",
      });
      if (response.status === 401 || response.status === 403) {
        setArchiveError("登录已过期，请重新登录");
        handleLogout();
        return;
      }
      const json = (await response.json().catch(() => null)) as
        | {
            code: number;
            message?: string;
            data?: { items?: Array<Record<string, unknown>> };
          }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        setArchiveError(json?.message || "获取归档对话失败");
        return;
      }
      const items = Array.isArray(json.data?.items) ? json.data?.items : [];
      const mapped = items
        .map((it) => {
          const id = typeof it.id === "string" ? it.id : "";
          const title = typeof it.title === "string" ? it.title : "未命名对话";
          const status = typeof it.status === "string" ? it.status : "archived";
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
        .sort((a, b) => {
          const left = new Date(b.last_message_at ?? b.updated_at).getTime();
          const right = new Date(a.last_message_at ?? a.updated_at).getTime();
          return left - right;
        });
      setArchivedConversations(mapped);
    } catch {
      setArchiveError("网络错误，请稍后重试");
    } finally {
      setArchiveLoading(false);
    }
  };

  const loadConversationsIfNeeded = () => {
    if (!isLoggedIn) return;
    if (conversations.length > 0) return;
    if (convLoading) return;
    void loadConversations();
  };

  const loadLlmModels = async () => {
    if (!isLoggedIn) return;
    if (llmLoading) return;
    setLlmLoading(true);
    setLlmError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/v1/models/llm", {
        method: "GET",
      });
      const json = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !json) {
        setLlmError("获取模型失败");
        return;
      }

      const models = normalizeLlmModels(json);
      setLlmModels(models);
      setModel((current) => {
        if (models.some((item) => item.id === current)) return current;
        return models.find((item) => item.isDefault)?.id ?? models[0]?.id ?? FALLBACK_LLM_MODEL.id;
      });
    } catch {
      setLlmError("网络错误，请稍后重试");
    } finally {
      setLlmLoading(false);
    }
  };

  const loadKnowledgeBases = async () => {
    if (!isLoggedIn) return;
    if (kbLoading) return;
    setKbLoading(true);
    setKbError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/v1/knowledge-bases", {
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

  useEffect(() => {
    if (!chatSidebarOpen) return;
    if (!isLoggedIn) return;
    if (conversations.length > 0) return;
    void loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSidebarOpen, isLoggedIn]);

  useEffect(() => {
    if (!conversationActionMenuId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-conversation-action-wrap]")) return;
      setConversationActionMenuId("");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConversationActionMenuId("");
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [conversationActionMenuId]);

  useEffect(() => {
    if (!conversationActionMenuId) return;
    const close = () => setConversationActionMenuId("");
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [conversationActionMenuId]);

  const archiveConversation = async (id: string) => {
    void id;
    setConversationActionMenuId("");
    setUserToast("当前接口清单未开放归档功能");
  };

  const pinConversation = async (id: string) => {
    if (!id) return;
    if (!isLoggedIn) return;
    if (conversationActionBusyId) return;
    setConversationActionBusyId(id);
    setConversationActionMenuId("");
    setPinnedConversationIds((prev) => [id, ...prev.filter((item) => item !== id)]);
    setUserToast("已置顶对话");
    setConversationActionBusyId("");
  };

  const deleteConversation = async (id: string) => {
    if (!id) return;
    if (!isLoggedIn) return;
    if (conversationActionBusyId) return;
    if (!window.confirm("确认删除这个对话吗？删除后不可恢复。")) return;
    setConversationActionBusyId(id);
    setConversationActionMenuId("");
    setConversations((prev) => prev.filter((c) => c.id !== id));
    setArchivedConversations((prev) => prev.filter((c) => c.id !== id));
    setPinnedConversationIds((prev) => prev.filter((item) => item !== id));
    if (conversationId === id) {
      setConversationId(null);
      setMessages([]);
    }
    setUserToast("已删除对话");
    setConversationActionBusyId("");
  };

  return (
    <div className={styles.frame}>
      <div className={styles.body}>
        <aside
          className={`${styles.sidebar} ${
            chatSidebarOpen ? styles.sidebarExpanded : styles.sidebarCollapsed
          }`}
          aria-label="对话侧边栏"
        >
          {chatSidebarOpen ? (
            <>
              <div className={styles.sidebarHeader}>
                <div className={styles.sidebarBrand} aria-label="ima">
                  <div className={styles.sidebarBrandIcon} aria-hidden="true" />
                  <div className={styles.sidebarBrandText}>expertise</div>
                </div>
                <button
                  className={styles.sidebarHeaderBtn}
                  type="button"
                  aria-label="收起边栏"
                  onClick={() => setChatSidebarOpen(false)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M6.5 5.5h11A2 2 0 0 1 19.5 7.5v9A2 2 0 0 1 17.5 18.5h-11A2 2 0 0 1 4.5 16.5v-9A2 2 0 0 1 6.5 5.5Z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M12 5.5v13"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>

              <button
                className={styles.chatSidebarPrimary}
                type="button"
                onClick={() => {
                  if (!isLoggedIn) {
                    setAuthOpen(true);
                    return;
                  }
                  startNewChat();
                  maybeCloseChatSidebarOnMobile();
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4.5 19.5h3.2l11-11a2.2 2.2 0 0 0 0-3.1l-.6-.6a2.2 2.2 0 0 0-3.1 0l-11 11V19.5Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M13.3 6.1 17.9 10.7"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <span>新聊天</span>
              </button>

              <button
                className={styles.chatSidebarSearchBtn}
                type="button"
                aria-label="搜索聊天"
                onClick={() => {
                  setSearchOpen(true);
                  loadConversationsIfNeeded();
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <path
                    d="M16.6 16.6 21 21"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <span>搜索聊天</span>
              </button>

              <div
                className={`${styles.chatSidebarRecentBox} ${
                  recentOpen ? styles.chatSidebarRecentBoxOpen : styles.chatSidebarRecentBoxClosed
                }`}
                aria-label="最近对话"
              >
                <button
                  className={styles.chatSidebarRecentHeader}
                  type="button"
                  aria-expanded={recentOpen}
                  onClick={() => {
                    setRecentOpen((v) => !v);
                    if (!recentOpen) loadConversationsIfNeeded();
                  }}
                >
                  <span className={styles.chatSidebarSectionTitle}>最近</span>
                  <svg
                    className={`${styles.chatSidebarChevron} ${
                      recentOpen ? styles.chatSidebarChevronOpen : ""
                    }`}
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

                <div
                  className={`${styles.chatSidebarList} ${
                    recentOpen ? styles.chatSidebarListOpen : styles.chatSidebarListClosed
                  }`}
                  role="list"
                >
                  {!isLoggedIn ? (
                    <div className={styles.chatSidebarEmpty}>登录后查看最近对话</div>
                  ) : convError ? (
                    <div className={styles.chatSidebarEmpty}>{convError}</div>
                  ) : convLoading && conversations.length === 0 ? (
                    <div className={styles.chatSidebarEmpty}>加载中…</div>
                  ) : visibleConversations.length === 0 ? (
                    <div className={styles.chatSidebarEmpty}>
                      {chatSidebarQuery.trim() ? "没有匹配的对话" : "暂无对话"}
                    </div>
                  ) : (
	                    visibleConversations.slice(0, 80).map((c) => (
	                      <div
	                        className={styles.chatSidebarItemRow}
	                        key={c.id}
	                        role="listitem"
	                        data-conversation-action-wrap
	                      >
	                        {renamingConversationId === c.id ? (
	                          <div
	                            className={`${styles.chatSidebarItem} ${
	                              c.id === conversationId ? styles.chatSidebarItemActive : ""
	                            }`}
	                          >
	                            <input
	                              className={styles.chatSidebarRenameInput}
	                              value={renameConversationDraft}
	                              autoFocus
	                              onChange={(event) => setRenameConversationDraft(event.target.value)}
	                              onKeyDown={(event) => {
	                                if (event.key === "Enter") {
	                                  event.preventDefault();
	                                  submitRenameConversation();
	                                }
	                                if (event.key === "Escape") {
	                                  event.preventDefault();
	                                  cancelRenameConversation();
	                                }
	                              }}
	                              onBlur={() => {
	                                if (!renameConversationDraft.trim()) {
	                                  cancelRenameConversation();
	                                  return;
	                                }
	                                submitRenameConversation();
	                              }}
	                            />
	                          </div>
	                        ) : (
	                          <button
	                            className={`${styles.chatSidebarItem} ${
	                              c.id === conversationId ? styles.chatSidebarItemActive : ""
	                            }`}
	                            type="button"
	                            onClick={() => {
	                              void openConversation(c.id);
	                              maybeCloseChatSidebarOnMobile();
	                            }}
	                          >
	                            <>
	                              <div className={styles.chatSidebarItemTitle}>{c.title}</div>
	                              <div className={styles.chatSidebarItemMeta}>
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
	                              </div>
	                            </>
	                          </button>
	                        )}

	                        {CONVERSATION_ACTIONS_ENABLED ? (
	                          <button
	                            className={styles.chatSidebarItemActionBtn}
	                            type="button"
	                            aria-label="更多操作"
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleConversationActionMenu(c.id, event.currentTarget);
                            }}
	                          >
	                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
	                              <circle cx="5" cy="12" r="2" fill="currentColor" />
	                              <circle cx="12" cy="12" r="2" fill="currentColor" />
	                              <circle cx="19" cy="12" r="2" fill="currentColor" />
	                            </svg>
	                          </button>
	                        ) : null}
	                      </div>
	                    ))
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className={styles.sidebarIconStack} aria-label="快捷入口">
              <div className={styles.tooltipWrap}>
                <button
                  className={styles.sidebarBrandBtn}
                  type="button"
                  aria-label="打开边栏"
                  onClick={() =>
                    openChatSidebarAnd(() => {
                      if (isLoggedIn && conversations.length === 0 && !convLoading)
                        void loadConversations();
                    })
                  }
                >
                  <img
                    className={styles.sidebarBrandLogo}
                    src="/window.svg"
                    alt=""
                    aria-hidden="true"
                  />
                  <svg
                    className={styles.sidebarBrandOpenIcon}
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M6.5 5.5h11A2 2 0 0 1 19.5 7.5v9A2 2 0 0 1 17.5 18.5h-11A2 2 0 0 1 4.5 16.5v-9A2 2 0 0 1 6.5 5.5Z"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M12 5.5v13"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
                <div className={styles.tooltip} role="status">
                  <span>打开边栏</span>
                </div>
              </div>

            </div>
          )}

              <div className={styles.sidebarBottom}>
            <div className={styles.avatarWrap} ref={avatarWrapRef}>
              <button
                className={styles.accountBtn}
                type="button"
                aria-label="账号信息"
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
                <span
                  className={`${styles.avatarBtn} ${
                    isLoggedIn ? styles.avatarBtnLoggedIn : ""
                  }`}
                  aria-hidden="true"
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
                </span>
                {isLoggedIn ? (
                  <span className={styles.accountText}>
                    <span className={styles.accountName}>{userName}</span>
                    <span className={styles.accountPlan}>{billingPlanLabel || "Free"}</span>
                  </span>
                ) : null}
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
                        ["knowledge", "知识库管理"],
                        ["authorization", "管理授权"],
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
                  ) : null}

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
          </div>
        </aside>

        {chatSidebarOpen ? (
          <button
            className={styles.chatSidebarBackdrop}
            type="button"
            aria-label="关闭对话侧边栏"
            onClick={() => setChatSidebarOpen(false)}
          />
        ) : null}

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
                  onClick={startNewChat}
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
                          .filter(
                            (answer) =>
                              answer.content.trim() ||
                              (answer.reasoningSteps?.length ?? 0) > 0
                          )
                          .map((answer) => {
                            const reasoningSteps = answer.reasoningSteps ?? [];
                            const reasoningActive = reasoningSteps.some(
                              (step) => step.status === "active" || step.status === "pending"
                            );
                            const hasAnswerContent = !!answer.content.trim();

                            return (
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
                                {reasoningSteps.length > 0 && !hasAnswerContent ? (
                                  <div className={styles.reasoningPanel}>
                                    <div className={styles.reasoningHeader}>
                                      <span>多跳处理</span>
                                      <span className={styles.reasoningMeta}>
                                        {reasoningActive ? "进行中" : "处理中"}
                                      </span>
                                    </div>
                                    <div className={styles.reasoningSteps}>
                                      {reasoningSteps.map((step) => (
                                        <div
                                          className={`${styles.reasoningStep} ${
                                            step.status === "active"
                                              ? styles.reasoningStepActive
                                              : step.status === "done"
                                                ? styles.reasoningStepDone
                                                : step.status === "error"
                                                  ? styles.reasoningStepError
                                                  : ""
                                          }`}
                                          key={step.id}
                                        >
                                          <span className={styles.reasoningDot} aria-hidden="true" />
                                          <span className={styles.reasoningStepText}>
                                            <span className={styles.reasoningStepTitle}>
                                              {step.title}
                                            </span>
                                            {step.detail ? (
                                              <span className={styles.reasoningStepDetail}>
                                                {step.detail}
                                              </span>
                                            ) : null}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}
                                {hasAnswerContent ? (
                                  <div className={styles.answerContent}>
                                    {renderMarkdown(answer.content)}
                                  </div>
                              ) : null}
                              {answer.references && answer.references.length > 0 ? (
                                <div className={styles.referenceWrap}>
                                  <button
                                    className={styles.referenceSummary}
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      const target = (event.target as HTMLElement).closest<HTMLElement>(
                                        "[data-reference-index]"
                                      );
                                      const rawIndex = target?.dataset.referenceIndex;
                                      const parsedIndex = rawIndex
                                        ? Number.parseInt(rawIndex, 10)
                                        : 0;
                                      const nextIndex =
                                        Number.isInteger(parsedIndex) &&
                                        parsedIndex >= 0 &&
                                        parsedIndex < (answer.references?.length ?? 0)
                                          ? parsedIndex
                                          : 0;
                                      setReferenceDialog({
                                        references: answer.references ?? [],
                                        index: nextIndex,
                                      });
                                    }}
                                  >
                                    <span className={styles.referenceText}>
                                      引用 {answer.references.length} 篇资料作为参考
                                    </span>
                                    <span className={styles.referencePills} aria-hidden="true">
                                      {answer.references.map((ref, refIndex) => (
                                        <span
                                          className={styles.referencePill}
                                          key={`${answer.id}-ref-${ref.document_id}-${refIndex}`}
                                          data-reference-index={refIndex}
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
                            );
                          })}

                        {chatSending &&
                        index === chatTurns.length - 1 &&
                        !turn.answers.some(
                          (answer) =>
                            answer.content.trim() ||
                            (answer.reasoningSteps?.length ?? 0) > 0
                        ) ? (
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
                                {ARCHIVE_FEATURE_ENABLED ? (
                                  <button
                                    className={styles.convHeaderBtn}
                                    type="button"
                                    onClick={() => void archiveConversation(c.id)}
                                  >
                                    归档
                                  </button>
                                ) : null}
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
                      onClick={() => {
                        if (!isLoggedIn) {
                          setAuthOpen(true);
                          return;
                        }
                        setDsOpen((value) => {
                          const next = !value;
                          if (next) void loadLlmModels();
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
                          {llmLoading ? (
                            <div className={styles.modelState}>正在加载模型…</div>
                          ) : null}
                          {!llmLoading && llmError ? (
                            <div className={styles.modelState}>{llmError}</div>
                          ) : null}
                          {llmModels.map((item) => (
                            <button
                              key={item.id}
                              className={`${styles.modelOption} ${
                                model === item.id ? styles.modelOptionActive : ""
                              }`}
                              type="button"
                              onClick={() => setModel(item.id)}
                            >
                              <span className={styles.modelText}>
                                <span
                                  className={`${styles.modelName} ${
                                    model === item.id ? styles.modelNameActive : ""
                                  }`}
                                >
                                  {item.name}
                                </span>
                                <span className={styles.modelDesc}>{item.description}</span>
                              </span>
                              {model === item.id ? (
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
                      chatSending || canSend ? styles.sendBtnActive : ""
                    }`}
                    type="button"
                    aria-label={chatSending ? "停止生成" : "发送"}
                    disabled={!canSend && !chatSending}
                    onClick={() => void (chatSending ? cancelChat() : sendChat())}
                  >
                    {chatSending ? (
                      <svg
                        className={styles.iconSvg}
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <rect
                          x="6"
                          y="6"
                          width="12"
                          height="12"
                          rx="2"
                          fill="currentColor"
                        />
                      </svg>
                    ) : (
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
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>

      {referenceDialog ? (
        <div
          className={styles.referenceDialog}
          role="dialog"
          aria-label="全部参考资料"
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
            <h2 className={styles.referenceDialogTitle}>全部参考资料</h2>
          </div>

          <div className={styles.referenceDrawerList} aria-label="参考资料列表">
            {referenceDialog.references.map((ref, index) => {
              const snippet =
                stripMarkdownSyntax(ref.snippet ?? "") ||
                "这条参考资料没有返回片段内容。";
              const meta =
                ref.document_id && ref.document_id !== ref.title ? ref.document_id : "";

              return (
                <article
                  className={`${styles.referenceDrawerCard} ${
                    index === referenceDialog.index ? styles.referenceDrawerCardActive : ""
                  }`}
                  key={`${ref.document_id || ref.title}-${index}`}
                  aria-label={`查看第 ${index + 1} 篇参考资料`}
                >
                  <div className={styles.referenceDrawerCardTop}>
                    <span className={styles.referenceDrawerIndex}>{index + 1}</span>
                    <span className={styles.referenceDrawerCardTitle}>
                      {ref.title || `参考资料 ${index + 1}`}
                    </span>
                  </div>
                  {meta ? (
                    <div className={styles.referenceDrawerCardMeta}>{meta}</div>
                  ) : null}
                  <div className={styles.referenceDrawerCardSnippet}>{snippet}</div>
                  <div className={styles.referencePreviewRow}>
                    {ref.preview_url ? (
                      <a
                        className={styles.referencePreviewLink}
                        href={ref.preview_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        预览文件
                      </a>
                    ) : (
                      <span className={styles.referencePreviewDisabled}>暂无预览链接</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      {searchOpen ? (
        <div className={styles.modalOverlay} role="presentation">
          <button
            className={styles.modalBackdrop}
            type="button"
            aria-label="关闭搜索弹窗"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery("");
            }}
          />
          <div className={styles.searchDialog} role="dialog" aria-modal="true" aria-label="搜索聊天">
            <div className={styles.searchDialogHeader}>
              <div className={styles.searchInputWrap}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z" stroke="currentColor" strokeWidth="2" />
                  <path d="M16.6 16.6 21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  className={styles.searchDialogInput}
                  placeholder="搜索聊天..."
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => loadConversationsIfNeeded()}
                />
              </div>
              <button
                className={styles.searchDialogClose}
                type="button"
                aria-label="关闭"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery("");
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <button
              className={styles.searchNewChatBtn}
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery("");
                startNewChat();
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4.5 19.5h3.2l11-11a2.2 2.2 0 0 0 0-3.1l-.6-.6a2.2 2.2 0 0 0-3.1 0l-11 11V19.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <path d="M13.3 6.1 17.9 10.7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <span>新聊天</span>
            </button>

            <div className={styles.searchDialogList}>
              {searchGroupedConversations.map((group) => (
                <div className={styles.searchGroup} key={group.label}>
                  <div className={styles.searchGroupLabel}>{group.label}</div>
                  {group.items.map((c) => (
                    <button
                      key={c.id}
                      className={styles.searchItem}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery("");
                        void openConversation(c.id);
                        maybeCloseChatSidebarOnMobile();
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M7.2 18.8 4.5 21V7.5C4.5 6.4 5.4 5.5 6.5 5.5h11c1.1 0 2 .9 2 2v7c0 1.1-.9 2-2 2h-7.9L7.2 18.8Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                      </svg>
                      <span className={styles.searchItemTitle}>{c.title}</span>
                    </button>
                  ))}
                </div>
              ))}
              {searchFilteredConversations.length === 0 ? (
                <div className={styles.searchEmpty}>
                  {searchQuery.trim() ? "没有匹配的对话" : "暂无对话"}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {ARCHIVE_FEATURE_ENABLED && archiveOpen ? (
        <div className={styles.modalOverlay} role="presentation">
          <button
            className={styles.modalBackdrop}
            type="button"
            aria-label="关闭归档弹窗"
            onClick={() => {
              setArchiveOpen(false);
              setArchiveQuery("");
              setArchiveError("");
            }}
          />
          <div className={styles.searchDialog} role="dialog" aria-modal="true" aria-label="归档对话">
            <div className={styles.searchDialogHeader}>
              <div className={styles.searchInputWrap}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4.5 7.5h15v9c0 1.1-.9 2-2 2h-11c-1.1 0-2-.9-2-2v-9Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path d="M4.5 9.5h15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  className={styles.searchDialogInput}
                  placeholder="搜索归档对话..."
                  autoFocus
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  onFocus={() => void loadArchivedConversations()}
                />
              </div>
              <button
                className={styles.searchDialogClose}
                type="button"
                aria-label="关闭"
                onClick={() => {
                  setArchiveOpen(false);
                  setArchiveQuery("");
                  setArchiveError("");
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className={styles.searchDialogList}>
              {archiveLoading ? <div className={styles.searchEmpty}>加载中…</div> : null}
              {!archiveLoading && archiveError ? (
                <div className={styles.searchEmpty}>{archiveError}</div>
              ) : null}
              {!archiveLoading && !archiveError
                ? archiveFilteredConversations.map((c) => (
                    <button
                      key={c.id}
                      className={styles.searchItem}
                      type="button"
                      onClick={() => {
                        setArchiveOpen(false);
                        setArchiveQuery("");
                        void openConversation(c.id);
                        maybeCloseChatSidebarOnMobile();
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M7.2 18.8 4.5 21V7.5C4.5 6.4 5.4 5.5 6.5 5.5h11c1.1 0 2 .9 2 2v7c0 1.1-.9 2-2 2h-7.9L7.2 18.8Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                      </svg>
                      <span className={styles.searchItemTitle}>{c.title}</span>
                    </button>
                  ))
                : null}
              {!archiveLoading && !archiveError && archiveFilteredConversations.length === 0 ? (
                <div className={styles.searchEmpty}>
                  {archiveQuery.trim() ? "没有匹配的归档对话" : "暂无归档对话"}
                </div>
              ) : null}
            </div>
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

	      {CONVERSATION_ACTIONS_ENABLED && conversationActionMenuId && typeof document !== "undefined"
	        ? createPortal(
	            <div
	              className={`${styles.chatSidebarActionMenu} ${styles.chatSidebarActionMenuFloating}`}
	              style={conversationActionMenuStyle}
	              data-conversation-action-wrap
	            >
	              <button
	                className={styles.chatSidebarActionMenuItem}
	                type="button"
	                onClick={() => startRenameConversation(conversationActionMenuId)}
	              >
	                重命名
	              </button>
	              <button
	                className={styles.chatSidebarActionMenuItem}
	                type="button"
	                onClick={() => togglePinConversationLocal(conversationActionMenuId)}
	              >
	                {pinnedConversationIds.includes(conversationActionMenuId) ? "取消置顶" : "置顶"}
	              </button>
	              <button
	                className={`${styles.chatSidebarActionMenuItem} ${styles.chatSidebarActionMenuItemDanger}`}
	                type="button"
	                onClick={() => deleteConversationLocal(conversationActionMenuId)}
	              >
	                删除
	              </button>
            </div>,
            document.body
          )
        : null}

      {userToast ? (
        <div className={styles.toastTop} role="status" aria-live="polite">
          {userToast}
        </div>
      ) : null}

    </div>
  );
}
