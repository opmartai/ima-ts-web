"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { formatChinaDateTime } from "@/lib/datetime";
import { fetchWithAdminAutoRefresh } from "@/lib/clientAuth";
import UserAvatarMenu from "../_components/UserAvatarMenu";
import shell from "../page.module.css";
import styles from "./page.module.css";

type AdminView = "monitoring" | "knowledge" | "authorization" | "plans" | "orders";
type SectionNavItem = { id: string; label: string };

type ApiEnvelope<T> = {
  code: number;
  message?: string;
  data?: T;
};

type AdminOverview = {
  organization_id?: string;
  stats?: Record<string, number>;
  performance?: Record<string, unknown>;
  observability?: {
    audit_log_count?: number;
    alerts?: Array<Record<string, unknown>>;
  };
};

type AdminMetrics = {
  request_count?: number;
  error_count?: number;
  p50_latency_ms?: number;
  p95_latency_ms?: number;
  p99_latency_ms?: number;
};

type AuditLog = {
  id?: string;
  action?: string;
  target_type?: string;
  target_id?: string;
  ip_address?: string;
  created_at?: string;
};

type AiAnswer = {
  id?: string;
  conversation_id?: string;
  model_name?: string;
  total_tokens?: number;
  latency_ms?: number;
  answer_status?: string;
  created_at?: string;
};

type RetrievalLog = {
  id?: string;
  conversation_id?: string;
  query?: string;
  retrieved_count?: number;
  latency_ms?: number;
  created_at?: string;
};

type KnowledgeBase = {
  id: string;
  name: string;
  description?: string;
  visibility?: string;
  scope?: string;
  status?: string;
  version?: number;
  created_at?: string;
  updated_at?: string;
};

type KnowledgeDocument = {
  id: string;
  knowledge_base_id?: string;
  title?: string;
  source_type?: string;
  mime_type?: string;
  parse_status?: string;
  kb_status?: string;
  chunk_count?: number;
  created_at?: string;
};

type DocumentJob = {
  id: string;
  document_id?: string;
  type?: string;
  status?: string;
  progress?: number;
  error_message?: string;
  created_at?: string;
  updated_at?: string;
};

type AdminRole = "User" | "Admin" | "Expert" | "Ops";

type RoleGrantRecord = {
  id: string;
  user_id: string;
  role: AdminRole;
  granted_at: string;
};

type SubscriptionPlan = {
  id?: string;
  code: string;
  name: string;
  billing_cycle?: string;
  price_amount?: number;
  currency?: string;
  monthly_question_limit?: number;
  monthly_token_limit?: number;
  max_concurrency?: number;
  max_team_members?: number;
  model_tier?: string;
  sort_order?: number;
  status?: string;
};

type PaymentOrder = {
  id?: string;
  order_no?: string;
  provider?: string;
  amount?: number;
  currency?: string;
  status?: string;
  created_at?: string;
};

type JsonRecord = Record<string, unknown>;
type UploadTarget = {
  uploadUrl: string;
  headers: Record<string, string>;
};
type MultipartUploadTarget = UploadTarget & {
  partNumber: number;
};

const MULTIPART_THRESHOLD_BYTES = 20 * 1024 * 1024;
const DEFAULT_MULTIPART_PART_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_PARTS = 1000;

const adminViews: Array<{ id: AdminView; label: string; pill: string }> = [
  { id: "knowledge", label: "知识库管理", pill: "内容资产" },
  { id: "authorization", label: "管理授权", pill: "权限管理" },
];

const adminRoleOptions: AdminRole[] = ["User", "Admin", "Expert", "Ops"];

const adminSections: Record<AdminView, SectionNavItem[]> = {
  monitoring: [
    { id: "monitoring-overview", label: "监控与审计" },
    { id: "monitoring-audit-logs", label: "审计日志" },
    { id: "monitoring-ai-answers", label: "AI 回答记录" },
    { id: "monitoring-retrieval-logs", label: "检索日志" },
  ],
  knowledge: [
    { id: "knowledge-overview", label: "知识库管理" },
    { id: "knowledge-list", label: "知识库列表" },
    { id: "knowledge-documents", label: "文档管理" },
  ],
  authorization: [
    { id: "authorization-overview", label: "管理授权" },
    { id: "authorization-grant", label: "角色授权" },
    { id: "authorization-records", label: "授权记录" },
  ],
  plans: [
    { id: "plans-overview", label: "订阅计划管理" },
    { id: "plans-list", label: "计划列表" },
  ],
  orders: [
    { id: "orders-overview", label: "订单管理" },
    { id: "orders-list", label: "订单列表" },
  ],
};

const viewSet = new Set(adminViews.map((view) => view.id));

async function parseResponse<T>(response: Response) {
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !json || json.code !== 0) {
    throw new Error(json?.message || "请求失败");
  }
  return json.data as T;
}

async function adminFetch<T>(url: string, init?: RequestInit) {
  const response = await fetchWithAdminAutoRefresh(url, init);
  return parseResponse<T>(response);
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" ? (value as JsonRecord) : null;
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function asPositiveInt(value: unknown) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function pickUploadSessionId(payload: unknown) {
  const record = asRecord(payload);
  if (!record) return "";
  const uploadSession =
    record.uploadSession && typeof record.uploadSession === "object"
      ? (record.uploadSession as JsonRecord)
      : record.upload_session && typeof record.upload_session === "object"
        ? (record.upload_session as JsonRecord)
        : null;
  return (
    asString(record.uploadSessionId) ||
    asString(record.upload_session_id) ||
    asString(record.sessionId) ||
    asString(record.session_id) ||
    asString(uploadSession?.id) ||
    asString(uploadSession?.uploadSessionId) ||
    asString(uploadSession?.upload_session_id) ||
    asString(record.id)
  );
}

function pickPartSizeBytes(payload: unknown) {
  const record = asRecord(payload);
  if (!record) return 0;
  return (
    asPositiveInt(record.partSizeBytes) ||
    asPositiveInt(record.part_size_bytes) ||
    asPositiveInt(record.recommendedPartSizeBytes) ||
    asPositiveInt(record.recommended_part_size_bytes) ||
    asPositiveInt(record.partSize) ||
    asPositiveInt(record.part_size)
  );
}

function normalizeHeaders(value: unknown) {
  const record = asRecord(value);
  if (!record) return {};
  const headers: Record<string, string> = {};
  for (const [key, val] of Object.entries(record)) {
    if (typeof val === "string" && val.trim()) {
      headers[key] = val.trim();
    }
  }
  return headers;
}

function normalizeUploadTarget(payload: unknown): UploadTarget | null {
  const record = asRecord(payload);
  if (!record) return null;
  const uploadUrl =
    asString(record.uploadUrl) ||
    asString(record.upload_url) ||
    asString(record.presignedUrl) ||
    asString(record.presigned_url) ||
    asString(record.signedUrl) ||
    asString(record.signed_url) ||
    asString(record.url);
  if (!uploadUrl) return null;
  const primaryHeaders = normalizeHeaders(record.headers);
  const requiredHeaders = normalizeHeaders(record.requiredHeaders);
  const requiredHeadersAlt = normalizeHeaders(record.required_headers);
  const headers =
    Object.keys(primaryHeaders).length > 0
      ? primaryHeaders
      : Object.keys(requiredHeaders).length > 0
        ? requiredHeaders
        : requiredHeadersAlt;
  return { uploadUrl, headers };
}

function normalizeMultipartTarget(payload: unknown): MultipartUploadTarget | null {
  const record = asRecord(payload);
  if (!record) return null;
  const upload = normalizeUploadTarget(record);
  if (!upload) return null;
  const partNumber =
    asPositiveInt(record.partNumber) ||
    asPositiveInt(record.part_number) ||
    asPositiveInt(record.partNo) ||
    asPositiveInt(record.part_no) ||
    asPositiveInt(record.number);
  if (!partNumber) return null;
  return { ...upload, partNumber };
}

function pickSingleUploadTarget(payload: unknown): UploadTarget | null {
  const direct = normalizeUploadTarget(payload);
  if (direct) return direct;
  const record = asRecord(payload);
  if (!record) return null;
  return (
    normalizeUploadTarget(record.upload) ||
    normalizeUploadTarget(record.target) ||
    normalizeUploadTarget(record.file) ||
    null
  );
}

function pickMultipartTargets(payload: unknown, partNumbers: number[]) {
  const fromArray = (value: unknown) =>
    Array.isArray(value)
      ? value.map((item) => normalizeMultipartTarget(item)).filter((item): item is MultipartUploadTarget => !!item)
      : [];

  const record = asRecord(payload);
  const candidates = [
    ...fromArray(payload),
    ...fromArray(record?.parts),
    ...fromArray(record?.items),
    ...fromArray(record?.presignedParts),
    ...fromArray(record?.presigned_parts),
  ];

  const partUrls = asRecord(record?.partUrls) || asRecord(record?.part_urls) || asRecord(record?.urls);
  if (partUrls) {
    for (const [key, value] of Object.entries(partUrls)) {
      const url = asString(value);
      const partNumber = asPositiveInt(key);
      if (!url || !partNumber) continue;
      candidates.push({ partNumber, uploadUrl: url, headers: {} });
    }
  }

  const map = new Map<number, MultipartUploadTarget>();
  for (const item of candidates) {
    if (!partNumbers.includes(item.partNumber) || !item.uploadUrl) continue;
    map.set(item.partNumber, item);
  }
  return partNumbers.map((partNumber) => map.get(partNumber) ?? null).filter((item): item is MultipartUploadTarget => !!item);
}

function normalizeEtag(value: string | null) {
  const etag = value?.trim() ?? "";
  return etag;
}

function normalizeView(value: string | null): AdminView {
  return viewSet.has(value as AdminView) ? (value as AdminView) : "knowledge";
}

function formatNumber(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return value.toLocaleString("zh-CN");
}

function formatMoney(amount: unknown, currency: string | undefined) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "-";
  try {
    return new Intl.NumberFormat("zh-CN", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency || "USD"} ${amount}`;
  }
}

function formatDate(value: string | undefined) {
  return formatChinaDateTime(value) || "-";
}

function toFriendlyAdminError(error: unknown, fallback: string) {
  const message = (error as Error)?.message?.trim?.() || "";
  if (!message) return fallback;
  if (message.includes("Unexpected document ingestion error")) {
    return "后端文档入库服务异常，当前删除/上传可能失败，请稍后重试。";
  }
  return message;
}

function statusLabel(status: string | undefined) {
  const labels: Record<string, string> = {
    active: "生效中",
    inactive: "已下线",
    pending: "待处理",
    paid: "已支付",
    failed: "失败",
    canceled: "已取消",
    refunded: "已退款",
    success: "成功",
    succeeded: "成功",
  };
  return labels[status || ""] ?? status ?? "-";
}

function isSuccessStatus(status: string | undefined) {
  const normalized = (status ?? "").toLowerCase();
  return ["active", "success", "succeeded", "ready", "completed", "done"].includes(normalized);
}

function MetricCard({
  label,
  value,
  meta,
}: {
  label: string;
  value: string;
  meta?: string;
}) {
  return (
    <article className={styles.metricCard}>
      <div className={styles.metricLabel}>{label}</div>
      <div className={styles.metricValue}>{value}</div>
      {meta ? <div className={styles.metricMeta}>{meta}</div> : null}
    </article>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className={styles.emptyState}>{text}</div>;
}

function MonitoringPanel() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [aiAnswers, setAiAnswers] = useState<AiAnswer[]>([]);
  const [retrievalLogs, setRetrievalLogs] = useState<RetrievalLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminFetch<Record<string, unknown>>("/api/v1/ops/metrics");
      const counters = asRecord(data.counters) ?? {};
      setOverview({
        stats: {
          knowledge_bases: asPositiveInt(counters.knowledge_bases),
          documents: asPositiveInt(counters.documents),
          conversations: asPositiveInt(counters.conversations),
        },
      });
      setMetrics({
        request_count: asPositiveInt(counters.request_count),
        error_count: asPositiveInt(counters.error_count),
        p95_latency_ms: asPositiveInt(counters.p95_latency_ms),
      });
      setAuditLogs([]);
      setAiAnswers([]);
      setRetrievalLogs([]);
    } catch (err) {
      setError((err as Error)?.message || "加载失败");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const stats = overview?.stats ?? {};

  return (
    <section id="monitoring-overview" aria-label="监控与审计">
      <div className={styles.sectionHeader}>
        <div>
          <h1 className={styles.title}>监控与审计</h1>
          <p className={styles.subtitle}>系统概览、指标快照、审计日志与 AI 检索记录。</p>
        </div>
        <button className={styles.textBtn} type="button" onClick={() => void refresh()}>
          刷新
        </button>
      </div>

      {loading ? <div className={styles.state}>正在加载后台监控数据…</div> : null}
      {error ? <div className={styles.error}>{error}</div> : null}

      <div className={styles.metricGrid}>
        <MetricCard label="知识库" value={formatNumber(stats.knowledge_bases)} />
        <MetricCard label="文档" value={formatNumber(stats.documents)} />
        <MetricCard label="会话" value={formatNumber(stats.conversations)} />
        <MetricCard label="请求量" value={formatNumber(metrics?.request_count)} />
        <MetricCard label="错误数" value={formatNumber(metrics?.error_count)} />
        <MetricCard label="P95 延迟" value={`${formatNumber(metrics?.p95_latency_ms)} ms`} />
      </div>

      <div className={styles.panelGrid}>
        <DataTable
          sectionId="monitoring-audit-logs"
          title="审计日志"
          columns={["动作", "目标", "IP", "时间"]}
          rows={auditLogs.slice(0, 8).map((log) => [
            log.action ?? "-",
            [log.target_type, log.target_id].filter(Boolean).join(" / ") || "-",
            log.ip_address ?? "-",
            formatDate(log.created_at),
          ])}
          empty="暂无审计日志。"
        />
        <DataTable
          sectionId="monitoring-ai-answers"
          title="AI 回答记录"
          columns={["模型", "Token", "延迟", "状态"]}
          rows={aiAnswers.slice(0, 8).map((answer) => [
            answer.model_name ?? "-",
            formatNumber(answer.total_tokens),
            `${formatNumber(answer.latency_ms)} ms`,
            statusLabel(answer.answer_status),
          ])}
          empty="暂无 AI 回答记录。"
        />
        <DataTable
          sectionId="monitoring-retrieval-logs"
          title="检索日志"
          columns={["问题", "命中", "延迟", "时间"]}
          rows={retrievalLogs.slice(0, 8).map((log) => [
            log.query ?? "-",
            formatNumber(log.retrieved_count),
            `${formatNumber(log.latency_ms)} ms`,
            formatDate(log.created_at),
          ])}
          empty="暂无检索日志。"
        />
      </div>
    </section>
  );
}

function KnowledgePanel() {
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [documentKbId, setDocumentKbId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState<"private" | "public" | "official">("private");
  const [uploadKbId, setUploadKbId] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");
  const [toast, setToast] = useState("");
  const [activeKbId, setActiveKbId] = useState("");
  const [kbDetail, setKbDetail] = useState<KnowledgeBase | null>(null);
  const [kbDetailLoading, setKbDetailLoading] = useState(false);
  const [kbDetailSaving, setKbDetailSaving] = useState(false);
  const [kbDetailError, setKbDetailError] = useState("");
  const [kbDetailDescription, setKbDetailDescription] = useState("");
  const [kbDetailEditing, setKbDetailEditing] = useState(false);
  const [kbDetailPosition, setKbDetailPosition] = useState({ left: 0, top: 0 });
  const kbDetailCloseTimer = useRef<number | null>(null);
  const kbDetailCache = useRef(new Map<string, KnowledgeBase>());
  const activeKbIdRef = useRef("");
  const kbDetailFocusedRef = useRef(false);

  // Document jobs hover tooltip
  const [jobDocId, setJobDocId] = useState("");
  const [jobDocTitle, setJobDocTitle] = useState("");
  const [jobs, setJobs] = useState<DocumentJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState("");
  const [jobsPosition, setJobsPosition] = useState({ left: 0, top: 0 });
  const jobHoverTimer = useRef<number | null>(null);
  const jobHoverDocId = useRef("");

  const fetchDocumentJobs = useCallback(async (docId: string, docTitle: string) => {
    if (!docId) return;
    setJobsLoading(true);
    setJobsError("");
    setJobs([]);
    try {
      const data = await adminFetch<{ items: DocumentJob[] }>(
        `/api/v1/documents/${encodeURIComponent(docId)}/jobs`
      );
      if (jobHoverDocId.current !== docId) return;
      setJobs(data.items ?? []);
    } catch (err) {
      if (jobHoverDocId.current !== docId) return;
      setJobsError((err as Error)?.message || "加载任务列表失败");
    } finally {
      if (jobHoverDocId.current === docId) setJobsLoading(false);
    }
  }, []);

  const handleDocMouseEnter = useCallback((docId: string, docTitle: string, event: React.MouseEvent) => {
    if (jobHoverTimer.current !== null) {
      window.clearTimeout(jobHoverTimer.current);
    }
    const popoverW = 360;
    const popoverH = 240;
    const gap = 10;
    const mouseX = event.clientX;
    const mouseY = event.clientY;

    // Center horizontally on mouse, show above mouse
    let left = mouseX - popoverW / 2;
    let top = mouseY - popoverH - gap;

    // Clamp left to viewport
    if (left < 8) left = 8;
    if (left + popoverW > window.innerWidth - 8) {
      left = window.innerWidth - popoverW - 8;
    }
    // If not enough room above, show below
    if (top < 8) {
      top = mouseY + gap;
    }

    setJobsPosition({ left, top });
    jobHoverDocId.current = docId;
    setJobDocId(docId);
    setJobDocTitle(docTitle);
    jobHoverTimer.current = window.setTimeout(() => {
      void fetchDocumentJobs(docId, docTitle);
    }, 200);
  }, [fetchDocumentJobs]);

  const handleDocMouseLeave = useCallback(() => {
    if (jobHoverTimer.current !== null) {
      window.clearTimeout(jobHoverTimer.current);
      jobHoverTimer.current = null;
    }
    jobHoverDocId.current = "";
    setJobDocId("");
    setJobDocTitle("");
    setJobs([]);
    setJobsError("");
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const kbData = await adminFetch<{ items: KnowledgeBase[] }>("/api/v1/knowledge-bases");
      const kbs = kbData.items ?? [];
      setKnowledgeBases(kbs);
      kbDetailCache.current = new Map(kbs.map((kb) => [kb.id, kb]));
      const docResults = await Promise.allSettled(
        kbs.map((kb) =>
          adminFetch<{ items: KnowledgeDocument[] }>(
            `/api/v1/knowledge-bases/${encodeURIComponent(kb.id)}/documents`
          ).then((docs) =>
            (docs.items ?? []).map((doc) => ({ ...doc, knowledge_base_id: doc.knowledge_base_id || kb.id }))
          )
        )
      );
      setDocuments(
        docResults.flatMap((result) => (result.status === "fulfilled" ? result.value : []))
      );
    } catch (err) {
      setError((err as Error)?.message || "加载知识库失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredDocuments = useMemo(() => {
    if (!documentKbId) return documents;
    return documents.filter((doc) => doc.knowledge_base_id === documentKbId);
  }, [documents, documentKbId]);

  const activeKnowledgeBase = useMemo(
    () => knowledgeBases.find((kb) => kb.id === activeKbId) ?? null,
    [activeKbId, knowledgeBases]
  );

  const clearKbDetailCloseTimer = () => {
    if (kbDetailCloseTimer.current !== null) {
      window.clearTimeout(kbDetailCloseTimer.current);
      kbDetailCloseTimer.current = null;
    }
  };

  const closeKbDetail = () => {
    clearKbDetailCloseTimer();
    activeKbIdRef.current = "";
    kbDetailFocusedRef.current = false;
    setActiveKbId("");
    setKbDetailError("");
    setKbDetailEditing(false);
  };

  const scheduleKbDetailClose = () => {
    clearKbDetailCloseTimer();
    kbDetailCloseTimer.current = window.setTimeout(() => {
      if (kbDetailFocusedRef.current) return;
      closeKbDetail();
    }, 160);
  };

  const updateKbDetailPosition = (anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect();
    const margin = 16;
    const popoverWidth = Math.min(360, window.innerWidth - margin * 2);
    const estimatedHeight = 210;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2 - popoverWidth / 2, margin),
      Math.max(margin, window.innerWidth - popoverWidth - margin)
    );
    const preferredTop = rect.top - estimatedHeight - 10;
    const top = Math.min(
      Math.max(preferredTop, margin),
      Math.max(margin, window.innerHeight - estimatedHeight - margin)
    );
    setKbDetailPosition({ left, top });
  };

  const openKbDetail = (kb: KnowledgeBase, anchor: HTMLElement) => {
    clearKbDetailCloseTimer();
    updateKbDetailPosition(anchor);
    activeKbIdRef.current = kb.id;
    setActiveKbId(kb.id);
    setKbDetailError("");
    setKbDetailEditing(false);

    const cached = kbDetailCache.current.get(kb.id) ?? kb;
    setKbDetail(cached);
    setKbDetailDescription(cached.description ?? "");

    setKbDetailLoading(true);
    void adminFetch<KnowledgeBase>(`/api/v1/knowledge-bases/${encodeURIComponent(kb.id)}`)
      .then((detail) => {
        kbDetailCache.current.set(kb.id, detail);
        setKnowledgeBases((current) =>
          current.map((item) => (item.id === kb.id ? { ...item, ...detail } : item))
        );
        if (activeKbIdRef.current !== kb.id) return;
        setKbDetail(detail);
        setKbDetailDescription(detail.description ?? "");
      })
      .catch((err) => {
        if (activeKbIdRef.current !== kb.id) return;
        setKbDetailError((err as Error)?.message || "加载知识库详情失败");
      })
      .finally(() => {
        if (activeKbIdRef.current === kb.id) setKbDetailLoading(false);
      });
  };

  const saveKbDescription = async (id: string) => {
    if (!id || kbDetailSaving) return;
    setKbDetailSaving(true);
    setKbDetailError("");
    try {
      const updated = await adminFetch<KnowledgeBase>(
        `/api/v1/knowledge-bases/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description: kbDetailDescription }),
        }
      );
      kbDetailCache.current.set(id, updated);
      setKbDetail(updated);
      setKbDetailDescription(updated.description ?? "");
      setKnowledgeBases((current) =>
        current.map((kb) => (kb.id === id ? { ...kb, ...updated } : kb))
      );
      setToast("描述已保存");
      setKbDetailEditing(false);
    } catch (err) {
      setKbDetailError((err as Error)?.message || "保存描述失败");
    } finally {
      setKbDetailSaving(false);
    }
  };

  const createKb = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || busy) return;
    setBusy("create-kb");
    setError("");
    try {
      const isOfficial = scope === "official";
      await adminFetch<KnowledgeBase>(
        isOfficial ? "/api/v1/admin/official-knowledge-bases" : "/api/v1/knowledge-bases",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            description: description.trim(),
            ...(isOfficial
              ? {}
              : { visibility: scope === "public" ? "tenant_public" : "private" }),
          }),
        }
      );
      setName("");
      setDescription("");
      setScope("private");
      setToast("创建成功");
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "创建知识库失败");
    } finally {
      setBusy("");
    }
  };

  const uploadDocument = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (!uploadKbId || !uploadFile || busy) return;
    setBusy("upload-doc");
    setError("");
    setUploadStatus("准备上传…");
    try {
      const title = String(data.get("title") ?? "").trim();
      const sourceName = uploadFile.name || "upload.bin";
      const ext = sourceName.includes(".") ? sourceName.slice(sourceName.lastIndexOf(".")) : "";
      const fileName = title ? (title.includes(".") ? title : `${title}${ext}`) : sourceName;
      const contentType = uploadFile.type || "application/octet-stream";

      if (uploadFile.size < MULTIPART_THRESHOLD_BYTES) {
        setUploadStatus("申请上传地址…");
        const initiateData = await adminFetch<unknown>("/api/v1/uploads/initiate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            knowledgeBaseId: uploadKbId,
            fileName,
            fileSizeBytes: uploadFile.size,
            contentType,
          }),
        });

        const uploadSessionId = pickUploadSessionId(initiateData);
        const uploadTarget = pickSingleUploadTarget(initiateData);
        if (!uploadSessionId || !uploadTarget?.uploadUrl) {
          throw new Error("上传地址响应缺少 uploadSessionId 或 uploadUrl");
        }

        setUploadStatus("上传文件中…");
        const uploadHeaders = new Headers(uploadTarget.headers);
        if (!uploadHeaders.has("Content-Type")) {
          uploadHeaders.set("Content-Type", contentType);
        }
        const putResponse = await fetch(uploadTarget.uploadUrl, {
          method: "PUT",
          headers: uploadHeaders,
          body: uploadFile,
        });
        if (!putResponse.ok) {
          throw new Error(`文件上传失败（${putResponse.status}）`);
        }
        const etag = normalizeEtag(putResponse.headers.get("etag"));

        setUploadStatus("提交上传完成…");
        await adminFetch("/api/v1/uploads/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            uploadSessionId,
            ...(etag ? { etag } : {}),
            fileSizeBytes: uploadFile.size,
          }),
        });
      } else {
        setUploadStatus("初始化分片上传…");
        const initData = await adminFetch<unknown>("/api/v1/uploads/multipart/initiate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            knowledgeBaseId: uploadKbId,
            fileName,
            fileSizeBytes: uploadFile.size,
            contentType,
          }),
        });
        const uploadSessionId = pickUploadSessionId(initData);
        if (!uploadSessionId) {
          throw new Error("分片上传初始化缺少 uploadSessionId");
        }

        const dynamicPartSize = pickPartSizeBytes(initData);
        const partSize = Math.max(dynamicPartSize || DEFAULT_MULTIPART_PART_SIZE_BYTES, DEFAULT_MULTIPART_PART_SIZE_BYTES);
        const totalParts = Math.ceil(uploadFile.size / partSize);
        if (!totalParts || totalParts > MAX_MULTIPART_PARTS) {
          throw new Error(`分片数量非法：${totalParts}`);
        }
        const partNumbers = Array.from({ length: totalParts }, (_, idx) => idx + 1);

        let needAbort = true;
        try {
          setUploadStatus(`申请分片地址（共 ${totalParts} 片）…`);
          const partsData = await adminFetch<unknown>("/api/v1/uploads/multipart/parts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uploadSessionId, partNumbers }),
          });
          const uploadTargets = pickMultipartTargets(partsData, partNumbers);
          if (uploadTargets.length !== partNumbers.length) {
            throw new Error("分片地址数量不完整");
          }
          const targetMap = new Map(uploadTargets.map((item) => [item.partNumber, item]));
          const completedParts: Array<{ partNumber: number; etag: string }> = [];

          for (let i = 0; i < partNumbers.length; i += 1) {
            const partNumber = partNumbers[i];
            const target = targetMap.get(partNumber);
            if (!target) throw new Error(`缺少第 ${partNumber} 片上传地址`);
            setUploadStatus(`上传分片 ${i + 1}/${partNumbers.length}…`);

            const start = (partNumber - 1) * partSize;
            const end = Math.min(uploadFile.size, start + partSize);
            const blob = uploadFile.slice(start, end);

            const partHeaders = new Headers(target.headers);
            if (!partHeaders.has("Content-Type")) {
              partHeaders.set("Content-Type", contentType);
            }

            const partResponse = await fetch(target.uploadUrl, {
              method: "PUT",
              headers: partHeaders,
              body: blob,
            });
            if (!partResponse.ok) {
              throw new Error(`第 ${partNumber} 片上传失败（${partResponse.status}）`);
            }
            const etag = normalizeEtag(partResponse.headers.get("etag"));
            if (!etag) {
              throw new Error(`第 ${partNumber} 片响应缺少 etag`);
            }
            completedParts.push({ partNumber, etag });
          }

          setUploadStatus("提交分片合并…");
          await adminFetch("/api/v1/uploads/multipart/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              uploadSessionId,
              parts: completedParts,
              fileSizeBytes: uploadFile.size,
            }),
          });
          needAbort = false;
        } finally {
          if (needAbort) {
            await fetchWithAdminAutoRefresh("/api/v1/uploads/multipart/abort", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ uploadSessionId }),
            }).catch(() => {});
          }
        }
      }

      form.reset();
      setUploadKbId("");
      setUploadFile(null);
      setUploadFileName("");
      setUploadStatus("");
      setToast("上传成功");
      await refresh();
    } catch (err) {
      setError(toFriendlyAdminError(err, "上传文档失败"));
      setUploadStatus("");
    } finally {
      setBusy("");
    }
  };

  const handleUploadFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setUploadFile(file ?? null);
    setUploadFileName(file?.name ?? "");
  };

  const deleteDocument = async (id: string) => {
    if (!id || busy) return;
    const ok = window.confirm("确认删除这个文档？");
    if (!ok) return;
    setBusy(id);
    setError("");
    try {
      const response = await fetchWithAdminAutoRefresh(`/api/v1/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(json?.message || "删除文档失败");
      }
      setToast("删除成功");
      await refresh();
    } catch (err) {
      setError(toFriendlyAdminError(err, "删除文档失败"));
    } finally {
      setBusy("");
    }
  };

  const deleteKnowledgeBase = async (id: string) => {
    if (!id || busy) return;
    const ok = window.confirm("确认删除（归档）这个知识库？");
    if (!ok) return;
    setBusy(`kb:${id}`);
    setError("");
    try {
      const response = await fetchWithAdminAutoRefresh(
        `/api/v1/knowledge-bases/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(json?.message || "删除知识库失败");
      }
      if (uploadKbId === id) setUploadKbId("");
      if (documentKbId === id) setDocumentKbId("");
      setToast("删除成功");
      await refresh();
    } catch (err) {
      setError(toFriendlyAdminError(err, "删除知识库失败"));
    } finally {
      setBusy("");
    }
  };

  const publishKnowledgeBase = async (kb: KnowledgeBase) => {
    if (!kb.id || busy) return;
    if (kb.visibility === "official_public") {
      setToast("该知识库已经公布");
      return;
    }
    const ok = window.confirm(`确认将“${kb.name}”公布为官方知识库？`);
    if (!ok) return;
    setBusy(`publish:${kb.id}`);
    setError("");
    try {
      await adminFetch<KnowledgeBase>("/api/v1/admin/official-knowledge-bases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: kb.name,
          ...(kb.description?.trim() ? { description: kb.description.trim() } : {}),
        }),
      });
      setToast("公布成功");
      await refresh();
    } catch (err) {
      setError(toFriendlyAdminError(err, "公布知识库失败"));
    } finally {
      setBusy("");
    }
  };

  const retryDocument = async (id: string) => {
    if (!id || busy) return;
    setBusy(id);
    setError("");
    try {
      await adminFetch(`/api/v1/documents/${encodeURIComponent(id)}/reindex`, {
        method: "POST",
      });
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "重试失败");
    } finally {
      setBusy("");
    }
  };

  return (
    <section id="knowledge-overview" aria-label="知识库管理">
      {toast ? (
        <div className={styles.toast} role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
      <div className={styles.sectionHeader}>
        <div>
          <h1 className={styles.title}>知识库管理</h1>
          <p className={styles.subtitle}>创建知识库、上传文档，并查看 KB 同步状态。</p>
        </div>
        <button className={styles.textBtn} type="button" onClick={() => void refresh()}>
          刷新
        </button>
      </div>

      {loading ? <div className={styles.state}>正在加载知识库数据…</div> : null}
      {error ? <div className={styles.error}>{error}</div> : null}

      <div className={styles.formBand}>
        <form className={styles.actionPanel} onSubmit={createKb}>
          <div className={styles.actionPanelText}>
            <div className={styles.actionPanelTitle}>新建知识库</div>
            <div className={styles.actionPanelHint}>用于承载后续上传的知识文档。</div>
          </div>
          <div className={styles.actionPanelFields}>
            <input
              className={styles.input}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="知识库名称"
            />
            <input
              className={styles.input}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="描述"
            />
            <select
              className={styles.input}
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as "private" | "public" | "official")
              }
              aria-label="知识库范围"
            >
              <option value="private">private</option>
              <option value="public">public</option>
              <option value="official">official</option>
            </select>
            <button className={styles.primaryBtn} type="submit" disabled={!name.trim() || !!busy}>
              创建知识库
            </button>
          </div>
        </form>

        <form className={styles.actionPanel} onSubmit={uploadDocument}>
          <div className={styles.actionPanelText}>
            <div className={styles.actionPanelTitle}>上传文档</div>
            <div className={styles.actionPanelHint}>选择目标知识库后上传 PDF、Word 或 TXT。</div>
          </div>
          <div className={styles.actionPanelFields}>
            <select
              className={styles.input}
              name="knowledge_base_id"
              value={uploadKbId}
              onChange={(event) => setUploadKbId(event.target.value)}
            >
              <option value="" disabled>
                选择知识库
              </option>
              {knowledgeBases.map((kb) => (
                <option key={kb.id} value={kb.id}>
                  {kb.name}
                </option>
              ))}
            </select>
            <input className={styles.input} name="title" placeholder="文档标题" />
            <label className={styles.filePicker}>
              <span>{uploadFileName || "选择文件"}</span>
              <input name="file" type="file" onChange={handleUploadFileChange} />
            </label>
            <button
              className={styles.primaryBtn}
              type="submit"
              disabled={!uploadKbId || !uploadFile || !!busy}
            >
              上传文档
            </button>
            {uploadStatus ? <div className={styles.state}>{uploadStatus}</div> : null}
          </div>
        </form>
      </div>

      <div className={styles.metricGrid}>
        <MetricCard label="知识库数量" value={formatNumber(knowledgeBases.length)} />
        <MetricCard label="文档数量" value={formatNumber(documents.length)} />
        <MetricCard
          label="同步成功"
          value={formatNumber(documents.filter((doc) => doc.kb_status === "succeeded").length)}
        />
      </div>

      <div className={styles.tableBlock} id="knowledge-list">
        <div className={styles.sectionTitle}>知识库</div>
        <div className={`${styles.table} ${styles.knowledgeTable}`}>
          <div className={`${styles.tableRow} ${styles.tableHead}`}>
            <div>名称</div>
            <div>范围</div>
            <div>状态</div>
            <div>更新时间</div>
            <div>操作</div>
          </div>
          {knowledgeBases.length > 0 ? (
            knowledgeBases.map((kb) => (
              <div className={styles.tableRow} key={kb.id}>
                <div
                  className={styles.kbNameWrap}
                  onMouseEnter={(event) => openKbDetail(kb, event.currentTarget)}
                  onMouseLeave={scheduleKbDetailClose}
                  onFocus={(event) => {
                    if (
                      !(event.relatedTarget instanceof Node) ||
                      !event.currentTarget.contains(event.relatedTarget)
                    ) {
                      kbDetailFocusedRef.current = true;
                      openKbDetail(kb, event.currentTarget);
                    }
                  }}
                  onBlur={(event) => {
                    if (
                      !(event.relatedTarget instanceof Node) ||
                      !event.currentTarget.contains(event.relatedTarget)
                    ) {
                      kbDetailFocusedRef.current = false;
                      scheduleKbDetailClose();
                    }
                  }}
                >
                  <button className={styles.kbNameButton} type="button">
                    {kb.name}
                  </button>
                </div>
                <div>{kb.visibility === "official_public" ? "official" : kb.scope ?? "-"}</div>
                <div>{statusLabel(kb.status)}</div>
                <div>{formatDate(kb.updated_at)}</div>
                <div className={styles.actionRow}>
                  <select
                    className={`${styles.input} ${styles.actionSelect}`}
                    defaultValue=""
                    disabled={!!busy}
                    aria-label={`${kb.name} 操作`}
                    onChange={(event) => {
                      const { value } = event.target;
                      event.target.value = "";
                      if (value === "delete") {
                        void deleteKnowledgeBase(kb.id);
                        return;
                      }
                      if (value === "publish") {
                        void publishKnowledgeBase(kb);
                      }
                    }}
                  >
                    <option value="" disabled>
                      操作
                    </option>
                    <option value="delete">删除</option>
                    <option value="publish" disabled={kb.visibility === "official_public"}>
                      公布
                    </option>
                  </select>
                </div>
              </div>
            ))
          ) : (
            <EmptyState text="暂无知识库。" />
          )}
        </div>
      </div>

      {activeKbId && activeKnowledgeBase && typeof document !== "undefined"
        ? createPortal(
            <div
              className={styles.kbDetailPopover}
              style={{
                left: kbDetailPosition.left,
                top: kbDetailPosition.top,
              }}
              role="dialog"
              aria-label="知识库详情"
              onMouseEnter={clearKbDetailCloseTimer}
              onMouseLeave={scheduleKbDetailClose}
              onFocus={() => {
                kbDetailFocusedRef.current = true;
              }}
              onBlur={(event) => {
                if (
                  !(event.relatedTarget instanceof Node) ||
                  !event.currentTarget.contains(event.relatedTarget)
                ) {
                  kbDetailFocusedRef.current = false;
                  scheduleKbDetailClose();
                }
              }}
	            >
	              <div className={styles.jobsHeader}>
	                <div className={styles.jobsTitle}>
	                  知识库 · {kbDetail?.name ?? activeKnowledgeBase.name}
	                </div>
	              </div>
	              {kbDetailError ? (
	                <div className={styles.kbDetailError}>{kbDetailError}</div>
	              ) : null}
	              {kbDetailLoading ? (
	                <div className={styles.jobsLoading}>加载中…</div>
	              ) : (
	                <div className={styles.jobsList}>
	                  <div className={styles.jobItem}>
	                    <div className={styles.jobTopRow}>
	                      <span className={styles.jobType}>知识库</span>
		                      <span
		                        className={`${styles.jobStatus} ${
		                          isSuccessStatus(kbDetail?.status ?? activeKnowledgeBase.status)
		                            ? styles.jobStatusActive
		                            : ""
		                        }`}
		                      >
		                        {statusLabel(kbDetail?.status ?? activeKnowledgeBase.status)}
		                      </span>
	                    </div>
	                    <div className={styles.kbDetailInfo}>
	                      <span>
	                        范围：{(kbDetail?.visibility ?? activeKnowledgeBase.visibility) === "official_public"
	                          ? "official"
	                          : kbDetail?.scope ?? activeKnowledgeBase.scope ?? "-"}
	                      </span>
	                      <span>
	                        创建：{formatDate(kbDetail?.created_at ?? activeKnowledgeBase.created_at)}
	                      </span>
		                      <span>
		                        更新：{formatDate(kbDetail?.updated_at ?? activeKnowledgeBase.updated_at)}
		                      </span>
		                      <span className={styles.kbDescriptionLine}>
		                        <span className={styles.kbDescriptionLabel}>描述：</span>
		                        {kbDetailEditing ? (
		                          <input
		                            className={styles.kbDescriptionInput}
		                            value={kbDetailDescription}
		                            autoFocus
		                            disabled={kbDetailSaving}
		                            onChange={(event) => setKbDetailDescription(event.target.value)}
		                            onKeyDown={(event) => {
		                              if (event.key === "Enter") {
		                                event.preventDefault();
		                                void saveKbDescription(activeKnowledgeBase.id);
		                              }
		                              if (event.key === "Escape") {
		                                setKbDetailDescription(
		                                  kbDetail?.description ?? activeKnowledgeBase.description ?? ""
		                                );
		                                setKbDetailEditing(false);
		                              }
		                            }}
		                          />
		                        ) : (
		                          <>
		                            <span className={styles.kbDescriptionValue}>
		                              {(kbDetail?.description ?? activeKnowledgeBase.description) || "-"}
		                            </span>
		                            <span className={styles.kbDescriptionMenuWrap}>
		                              <button
		                                className={styles.kbDescriptionDots}
		                                type="button"
		                                aria-label="描述操作"
		                                onClick={(event) => {
		                                  event.stopPropagation();
		                                  clearKbDetailCloseTimer();
		                                  setKbDetailDescription(
		                                    kbDetail?.description ??
		                                      activeKnowledgeBase.description ??
		                                      ""
		                                  );
		                                  setKbDetailEditing(true);
		                                }}
		                              >
		                                <span />
		                                <span />
		                                <span />
		                              </button>
		                            </span>
		                          </>
		                        )}
		                      </span>
		                    </div>
		                  </div>
	                </div>
	              )}
	            </div>,
            document.body
          )
        : null}

      {/* Document jobs tooltip */}
      {jobDocId
        ? createPortal(
            <div
              className={styles.jobsPopover}
              style={{ left: `${jobsPosition.left}px`, top: `${jobsPosition.top}px` }}
              onMouseEnter={() => {
                if (jobHoverTimer.current !== null) {
                  window.clearTimeout(jobHoverTimer.current);
                  jobHoverTimer.current = null;
                }
              }}
              onMouseLeave={handleDocMouseLeave}
            >
              <div className={styles.jobsHeader}>
                <div className={styles.jobsTitle}>
                  任务 · {jobDocTitle}
                </div>
              </div>
              {jobsLoading ? (
                <div className={styles.jobsLoading}>加载中…</div>
              ) : jobsError ? (
                <div className={styles.jobsError}>{jobsError}</div>
              ) : jobs.length > 0 ? (
                <div className={styles.jobsList}>
                  {jobs.map((job) => (
                    <div className={styles.jobItem} key={job.id}>
                      <div className={styles.jobTopRow}>
                        <span className={styles.jobType}>{job.type || "任务"}</span>
	                        <span
	                          className={`${styles.jobStatus} ${
	                            isSuccessStatus(job.status) ? styles.jobStatusActive : ""
	                          }`}
	                        >
	                          {statusLabel(job.status)}
	                        </span>
                      </div>
                      {typeof job.progress === "number" && job.progress > 0 ? (
                        <div className={styles.jobProgressBar}>
                          <div
                            className={styles.jobProgressFill}
                            style={{ width: `${Math.min(100, job.progress)}%` }}
                          />
                        </div>
                      ) : null}
                      {job.error_message ? (
                        <div className={styles.jobErrorMsg}>{job.error_message}</div>
                      ) : null}
                      <div className={styles.jobMeta}>
                        {job.created_at ? (
                          <span>创建：{formatDate(job.created_at)}</span>
                        ) : null}
                        {job.updated_at ? (
                          <span>更新：{formatDate(job.updated_at)}</span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={styles.jobsEmpty}>暂无任务记录</div>
              )}
            </div>,
            document.body
          )
        : null}

      <div className={styles.tableBlock} id="knowledge-documents">
        <div className={styles.sectionTitleRow}>
          <div className={styles.sectionTitle}>文档</div>
          <select
            className={`${styles.input} ${styles.sectionSelect}`}
            value={documentKbId}
            onChange={(event) => setDocumentKbId(event.target.value)}
            aria-label="按知识库筛选文档"
          >
            <option value="">按知识库查看</option>
            {knowledgeBases.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name}
              </option>
            ))}
          </select>
        </div>
        <div className={`${styles.table} ${styles.documentTable}`}>
          <div className={`${styles.tableRow} ${styles.tableHead}`}>
            <div>标题</div>
            <div>解析</div>
            <div>KB 状态</div>
            <div>分块</div>
            <div>操作</div>
          </div>
          {filteredDocuments.length > 0 ? (
            filteredDocuments.map((doc) => (
              <div
                className={styles.tableRow}
                key={doc.id}
                onMouseEnter={(e) => handleDocMouseEnter(doc.id, doc.title || doc.id, e)}
                onMouseLeave={handleDocMouseLeave}
              >
                <div className={styles.ellipsis}>{doc.title || doc.id}</div>
                <div>{statusLabel(doc.parse_status)}</div>
                <div>{statusLabel(doc.kb_status)}</div>
                <div>{formatNumber(doc.chunk_count)}</div>
                <div className={styles.actionRow}>
                  <button
                    className={`${styles.textBtn} ${styles.dangerBtn}`}
                    type="button"
                    disabled={!!busy}
                    onClick={() => void deleteDocument(doc.id)}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))
          ) : (
            <EmptyState text={documentKbId ? "该知识库暂无文档。" : "暂无文档。"} />
          )}
        </div>
      </div>
    </section>
  );
}

function AuthorizationPanel() {
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<AdminRole>("Expert");
  const [records, setRecords] = useState<RoleGrantRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const roleCounts = useMemo(() => {
    const counts = new Map<AdminRole, number>();
    for (const item of adminRoleOptions) counts.set(item, 0);
    for (const item of records) counts.set(item.role, (counts.get(item.role) ?? 0) + 1);
    return counts;
  }, [records]);

  const grantRole = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUserId = userId.trim();
    if (!trimmedUserId || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminFetch<{ user_id: string; role: AdminRole }>(
        `/api/v1/admin/users/${encodeURIComponent(trimmedUserId)}/roles`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        }
      );
      const nextRecord: RoleGrantRecord = {
        id: `${trimmedUserId}:${role}:${Date.now()}`,
        user_id: trimmedUserId,
        role,
        granted_at: new Date().toISOString(),
      };
      setRecords((current) => [nextRecord, ...current].slice(0, 20));
      setUserId("");
      setToast("授权成功");
    } catch (err) {
      setError(toFriendlyAdminError(err, "授权失败"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="authorization-overview" aria-label="管理授权">
      {toast ? (
        <div className={styles.toast} role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
      <div className={styles.sectionHeader}>
        <div>
          <h1 className={styles.title}>管理授权</h1>
          <p className={styles.subtitle}>为指定用户授予 User、Admin、Expert 或 Ops 角色。</p>
        </div>
      </div>

      {error ? <div className={styles.error}>{error}</div> : null}

      <div className={styles.formBand} id="authorization-grant">
        <form className={`${styles.actionPanel} ${styles.wideActionPanel}`} onSubmit={grantRole}>
          <div className={styles.actionPanelText}>
            <div className={styles.actionPanelTitle}>角色授权</div>
            <div className={styles.actionPanelHint}>输入用户 ID 后选择要授予的角色。</div>
          </div>
          <div className={styles.actionPanelFields}>
            <input
              className={styles.input}
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              placeholder="用户 ID"
            />
            <select
              className={styles.input}
              value={role}
              onChange={(event) => setRole(event.target.value as AdminRole)}
              aria-label="授权角色"
            >
              {adminRoleOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <button
              className={styles.primaryBtn}
              type="submit"
              disabled={!userId.trim() || busy}
            >
              {busy ? "授权中..." : "授予角色"}
            </button>
          </div>
        </form>
      </div>

      <div className={styles.metricGrid}>
        <MetricCard label="本次授权" value={formatNumber(records.length)} />
        <MetricCard label="Admin" value={formatNumber(roleCounts.get("Admin") ?? 0)} />
        <MetricCard label="Expert" value={formatNumber(roleCounts.get("Expert") ?? 0)} />
      </div>

      <div className={styles.tableBlock} id="authorization-records">
        <div className={styles.sectionTitle}>授权记录</div>
        <div className={`${styles.table} ${styles.authorizationTable}`}>
          <div className={`${styles.tableRow} ${styles.tableHead}`}>
            <div>用户 ID</div>
            <div>角色</div>
            <div>授权时间</div>
            <div>状态</div>
          </div>
          {records.length > 0 ? (
            records.map((item) => (
              <div className={styles.tableRow} key={item.id}>
                <div className={`${styles.ellipsis} ${styles.mono}`}>{item.user_id}</div>
                <div>{item.role}</div>
                <div>{formatDate(item.granted_at)}</div>
                <div>成功</div>
              </div>
            ))
          ) : (
            <EmptyState text="暂无授权记录。" />
          )}
        </div>
      </div>
    </section>
  );
}

function PlansPanel() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setPlans([]);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const createPlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      code: String(data.get("code") ?? "").trim(),
      name: String(data.get("name") ?? "").trim(),
      billing_cycle: String(data.get("billing_cycle") ?? "monthly"),
      price_amount: Number(data.get("price_amount") ?? 0),
      currency: String(data.get("currency") ?? "USD").trim() || "USD",
      monthly_question_limit: Number(data.get("monthly_question_limit") ?? 0),
      monthly_token_limit: Number(data.get("monthly_token_limit") ?? 0),
      max_concurrency: Number(data.get("max_concurrency") ?? 1),
      max_team_members: Number(data.get("max_team_members") ?? 1),
      model_tier: String(data.get("model_tier") ?? "base"),
      sort_order: Number(data.get("sort_order") ?? 0),
    };
    if (!payload.code || !payload.name) return;

    setBusy("create-plan");
    setError("");
    void payload;
    form.reset();
    setCreateOpen(false);
    setError("当前接口清单未开放订阅计划接口");
    setBusy("");
  };

  const togglePlan = async (plan: SubscriptionPlan) => {
    if (!plan.code || busy) return;
    const nextStatus = plan.status === "active" ? "inactive" : "active";
    setBusy(plan.code);
    setError("");
    void nextStatus;
    setError("当前接口清单未开放订阅计划接口");
    setBusy("");
  };

  return (
    <section id="plans-overview" aria-label="订阅计划管理">
      <div className={styles.sectionHeader}>
        <div>
          <h1 className={styles.title}>订阅计划管理</h1>
          <p className={styles.subtitle}>维护套餐价格、额度、模型档位和上下线状态。</p>
        </div>
        <div className={styles.headerActions}>
          <button
            className={styles.primaryBtn}
            type="button"
            onClick={() => setCreateOpen(true)}
          >
            创建计划
          </button>
          <button className={styles.textBtn} type="button" onClick={() => void refresh()}>
            刷新
          </button>
        </div>
      </div>

      {loading ? <div className={styles.state}>正在加载订阅计划…</div> : null}
      {error ? <div className={styles.error}>{error}</div> : null}

      {createOpen ? (
        <div className={styles.modalOverlay} role="presentation">
          <button
            className={styles.modalBackdrop}
            type="button"
            aria-label="关闭创建计划弹窗"
            onClick={() => setCreateOpen(false)}
          />
          <div
            className={styles.planModal}
            role="dialog"
            aria-modal="true"
            aria-label="创建订阅计划"
          >
            <button
              className={styles.modalClose}
              type="button"
              aria-label="关闭"
              onClick={() => setCreateOpen(false)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6l12 12M18 6 6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            <div className={styles.modalTitle}>创建订阅计划</div>
            <p className={styles.modalSubtitle}>填写套餐基础信息、价格和使用额度。</p>

            <form className={styles.planModalForm} onSubmit={createPlan}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>计划编码</span>
                <input className={styles.fieldInput} name="code" placeholder="例如 pro_monthly" />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>名称</span>
                <input className={styles.fieldInput} name="name" placeholder="例如 Pro 月付" />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>计费周期</span>
                <select className={styles.fieldInput} name="billing_cycle" defaultValue="monthly">
                  <option value="monthly">monthly</option>
                  <option value="yearly">yearly</option>
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>价格</span>
                <input
                  className={styles.fieldInput}
                  name="price_amount"
                  type="number"
                  step="0.01"
                  placeholder="0"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>币种</span>
                <input className={styles.fieldInput} name="currency" defaultValue="USD" />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>月问答额度</span>
                <input
                  className={styles.fieldInput}
                  name="monthly_question_limit"
                  type="number"
                  defaultValue="100"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>月 Token 额度</span>
                <input
                  className={styles.fieldInput}
                  name="monthly_token_limit"
                  type="number"
                  defaultValue="0"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>最大并发</span>
                <input
                  className={styles.fieldInput}
                  name="max_concurrency"
                  type="number"
                  defaultValue="1"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>团队成员</span>
                <input
                  className={styles.fieldInput}
                  name="max_team_members"
                  type="number"
                  defaultValue="1"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>模型档位</span>
                <select className={styles.fieldInput} name="model_tier" defaultValue="base">
                  <option value="base">base</option>
                  <option value="pro">pro</option>
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>排序</span>
                <input
                  className={styles.fieldInput}
                  name="sort_order"
                  type="number"
                  defaultValue="0"
                />
              </label>

              <div className={styles.modalActions}>
                <button
                  className={styles.secondaryBtn}
                  type="button"
                  onClick={() => setCreateOpen(false)}
                >
                  取消
                </button>
                <button className={styles.primaryBtn} type="submit" disabled={busy === "create-plan"}>
                  {busy === "create-plan" ? "创建中..." : "创建"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <div className={styles.planGrid}>
        {plans.map((plan) => (
          <article className={styles.planCard} key={plan.code}>
            <div className={styles.planTop}>
              <div>
                <div className={styles.planName}>{plan.name}</div>
                <div className={styles.planCode}>{plan.code}</div>
              </div>
              <div className={styles.planPrice}>
                {formatMoney(plan.price_amount, plan.currency)}
                {plan.billing_cycle ? `/${plan.billing_cycle}` : ""}
              </div>
            </div>
            <ul className={styles.featureList}>
              <li>问答额度：{formatNumber(plan.monthly_question_limit)}</li>
              <li>Token 额度：{formatNumber(plan.monthly_token_limit)}</li>
              <li>团队成员：{formatNumber(plan.max_team_members)}</li>
              <li>模型档位：{plan.model_tier ?? "-"}</li>
              <li>状态：{statusLabel(plan.status)}</li>
            </ul>
            <button
              className={styles.planBtn}
              type="button"
              disabled={!!busy}
              onClick={() => void togglePlan(plan)}
            >
              {plan.status === "active" ? "下线计划" : "上线计划"}
            </button>
          </article>
        ))}
      </div>

      {!loading && plans.length === 0 ? <EmptyState text="暂无订阅计划。" /> : null}
    </section>
  );
}

function OrdersPanel() {
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [manualOrderNo, setManualOrderNo] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualReason, setManualReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setOrders([]);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const refund = async (orderNo: string, amount?: string, reason?: string) => {
    const id = orderNo.trim();
    if (!id || busy) return;
    setBusy(id);
    setError("");
    setMessage("");
    void amount;
    void reason;
    setError("当前接口清单未开放订单接口");
    setBusy("");
  };

  return (
    <section id="orders-overview" aria-label="订单管理">
      <div className={styles.sectionHeader}>
        <div>
          <h1 className={styles.title}>订单管理</h1>
          <p className={styles.subtitle}>查看支付订单，并对已支付订单发起退款。</p>
        </div>
        <button className={styles.textBtn} type="button" onClick={() => void refresh()}>
          刷新
        </button>
      </div>

      {loading ? <div className={styles.state}>正在加载订单…</div> : null}
      {error ? <div className={styles.error}>{error}</div> : null}
      {message ? <div className={styles.success}>{message}</div> : null}

      <form
        className={styles.formGrid}
        onSubmit={(event) => {
          event.preventDefault();
          void refund(manualOrderNo, manualAmount, manualReason);
        }}
      >
        <input
          className={styles.input}
          value={manualOrderNo}
          onChange={(event) => setManualOrderNo(event.target.value)}
          placeholder="订单号"
        />
        <input
          className={styles.input}
          value={manualAmount}
          onChange={(event) => setManualAmount(event.target.value)}
          type="number"
          step="0.01"
          placeholder="退款金额，空为全额"
        />
        <input
          className={styles.input}
          value={manualReason}
          onChange={(event) => setManualReason(event.target.value)}
          placeholder="退款原因"
        />
        <button className={styles.primaryBtn} type="submit" disabled={!manualOrderNo.trim() || !!busy}>
          发起退款
        </button>
      </form>

      <div className={styles.tableBlock} id="orders-list">
        <div className={styles.sectionTitle}>订单列表</div>
        <div className={`${styles.table} ${styles.orderTable}`}>
          <div className={`${styles.tableRow} ${styles.tableHead}`}>
            <div>订单号</div>
            <div>渠道</div>
            <div>金额</div>
            <div>状态</div>
            <div>创建时间</div>
            <div>操作</div>
          </div>
          {orders.length > 0 ? (
            orders.map((order) => {
              const orderNo = order.order_no || order.id || "";
              return (
                <div className={styles.tableRow} key={orderNo || order.created_at}>
                  <div className={`${styles.mono} ${styles.ellipsis}`}>{orderNo || "-"}</div>
                  <div>{order.provider || "-"}</div>
                  <div>{formatMoney(order.amount, order.currency)}</div>
                  <div>{statusLabel(order.status)}</div>
                  <div>{formatDate(order.created_at)}</div>
                  <div>
                    {orderNo && order.status === "paid" ? (
                      <button
                        className={`${styles.textBtn} ${styles.dangerBtn}`}
                        type="button"
                        disabled={!!busy}
                        onClick={() => void refund(orderNo)}
                      >
                        退款
                      </button>
                    ) : (
                      "-"
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <EmptyState text="暂无订单，或当前后端未开放订单列表接口。可使用上方订单号发起退款。" />
          )}
        </div>
      </div>
    </section>
  );
}

function DataTable({
  sectionId,
  title,
  columns,
  rows,
  empty,
}: {
  sectionId?: string;
  title: string;
  columns: string[];
  rows: string[][];
  empty: string;
}) {
  return (
    <div className={styles.tableBlock} id={sectionId}>
      <div className={styles.sectionTitle}>{title}</div>
      <div className={styles.table}>
        <div
          className={`${styles.tableRow} ${styles.tableHead}`}
          style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
        >
          {columns.map((column) => (
            <div key={column}>{column}</div>
          ))}
        </div>
        {rows.length > 0 ? (
          rows.map((row, rowIndex) => (
            <div
              className={styles.tableRow}
              key={`${title}-${rowIndex}`}
              style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
            >
              {row.map((cell, cellIndex) => (
                <div className={styles.ellipsis} key={`${title}-${rowIndex}-${cellIndex}`}>
                  {cell}
                </div>
              ))}
            </div>
          ))
        ) : (
          <EmptyState text={empty} />
        )}
      </div>
    </div>
  );
}

export default function AdminClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = normalizeView(searchParams.get("view"));
  const activeView = adminViews.find((item) => item.id === view) ?? adminViews[0];
  const sectionNav = adminSections[view] ?? adminSections.knowledge;
  const [activeSectionId, setActiveSectionId] = useState(sectionNav[0]?.id ?? "");
  const contentRef = useRef<HTMLDivElement | null>(null);

  const panel = useMemo(() => {
    if (view === "knowledge") return <KnowledgePanel />;
    if (view === "authorization") return <AuthorizationPanel />;
    if (view === "plans") return <PlansPanel />;
    if (view === "orders") return <OrdersPanel />;
    return <MonitoringPanel />;
  }, [view]);

  useEffect(() => {
    setActiveSectionId(sectionNav[0]?.id ?? "");
  }, [view, sectionNav]);

  useEffect(() => {
    const contentNode = contentRef.current;
    if (!contentNode || sectionNav.length === 0) return;

    let raf = 0;
    const updateActiveByScroll = () => {
      raf = 0;
      const currentTop = contentNode.scrollTop + 28;
      let candidate = sectionNav[0]?.id ?? "";
      for (const section of sectionNav) {
        const element = contentNode.querySelector(`#${section.id}`) as HTMLElement | null;
        if (!element) continue;
        if (element.offsetTop <= currentTop) candidate = section.id;
      }
      if (candidate) {
        setActiveSectionId((previous) => (candidate !== previous ? candidate : previous));
      }
    };

    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(updateActiveByScroll);
    };

    contentNode.addEventListener("scroll", onScroll, { passive: true });
    updateActiveByScroll();
    return () => {
      contentNode.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [sectionNav]);

  const scrollToSection = useCallback(
    (sectionID: string) => {
      const contentNode = contentRef.current;
      if (!contentNode) return;
      const target = contentNode.querySelector(`#${sectionID}`) as HTMLElement | null;
      if (!target) return;

      const contentRect = contentNode.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const top = contentNode.scrollTop + (targetRect.top - contentRect.top) - 8;
      contentNode.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      // Safari occasionally ignores the manual top calculation in nested scroll containers.
      target.scrollIntoView({ behavior: "smooth", block: "start", inline: "nearest" });
      setActiveSectionId(sectionID);
    },
    []
  );

  return (
    <div className={shell.frame}>
      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName="管理员" isAdmin />
        </aside>

        <main className={styles.stage}>
          <section className={styles.shell} aria-label="管理后台">
            <header className={styles.topbar} aria-label="顶部栏">
              <div className={styles.topbarLeft}>
                <button
                  className={styles.topbarBack}
                  type="button"
                  aria-label="返回首页"
                  onClick={() => router.push("/")}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M15 18 9 12l6-6"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <div className={styles.topbarTitle}>管理员</div>
              </div>

              <div className={styles.topbarRight}>
                <span className={styles.pill}>{activeView.label}</span>
                <span className={styles.pill}>{activeView.pill}</span>
              </div>
            </header>

            <div className={styles.layout}>
              <nav className={styles.side} aria-label="当前页面目录">
                {sectionNav.map((item) => (
                  <button
                    key={`admin-section-${item.id}`}
                    className={`${styles.sideItem} ${
                      activeSectionId === item.id ? styles.sideItemActive : ""
                    }`}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                  >
                    <span className={styles.sideItemLabel}>{item.label}</span>
                  </button>
                ))}
              </nav>
              <div
                className={styles.content}
                aria-label="内容区"
                ref={contentRef}
              >
                <div className={styles.contentInner}>{panel}</div>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
