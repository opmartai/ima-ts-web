"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { formatChinaDateTime } from "@/lib/datetime";
import { fetchWithLocalCache } from "@/lib/clientAuth";
import UserAvatarMenu from "../_components/UserAvatarMenu";
import shell from "../page.module.css";
import styles from "./page.module.css";

type AdminView = "monitoring" | "knowledge" | "plans" | "orders";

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
  scope?: string;
  status?: string;
  version?: number;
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

const adminViews: Array<{ id: AdminView; label: string; pill: string }> = [
  { id: "monitoring", label: "监控与审计", pill: "运行状态" },
  { id: "knowledge", label: "知识库管理", pill: "内容资产" },
  { id: "plans", label: "订阅计划管理", pill: "计费配置" },
  { id: "orders", label: "订单管理", pill: "支付订单" },
];

const viewSet = new Set(adminViews.map((view) => view.id));

async function parseResponse<T>(response: Response) {
  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !json || json.code !== 0) {
    throw new Error(json?.message || "请求失败");
  }
  return json.data as T;
}

async function adminFetch<T>(url: string, init?: RequestInit) {
  const response = await fetchWithLocalCache(url, init);
  return parseResponse<T>(response);
}

function normalizeView(value: string | null): AdminView {
  return viewSet.has(value as AdminView) ? (value as AdminView) : "monitoring";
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
    const results = await Promise.allSettled([
      adminFetch<AdminOverview>("/api/admin/overview"),
      adminFetch<AdminMetrics>("/api/admin/metrics"),
      adminFetch<{ items: AuditLog[] }>("/api/admin/audit-logs"),
      adminFetch<{ items: AiAnswer[] }>("/api/admin/ai-answers"),
      adminFetch<{ items: RetrievalLog[] }>("/api/admin/retrieval-logs"),
    ]);

    if (results[0].status === "fulfilled") setOverview(results[0].value);
    if (results[1].status === "fulfilled") setMetrics(results[1].value);
    if (results[2].status === "fulfilled") setAuditLogs(results[2].value.items ?? []);
    if (results[3].status === "fulfilled") setAiAnswers(results[3].value.items ?? []);
    if (results[4].status === "fulfilled") setRetrievalLogs(results[4].value.items ?? []);

    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") {
      setError(failed.reason instanceof Error ? failed.reason.message : "加载失败");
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
    <section aria-label="监控与审计">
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
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState<"private" | "public">("private");
  const [uploadKbId, setUploadKbId] = useState("");
  const [uploadFileName, setUploadFileName] = useState("");
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [kbData, docData] = await Promise.all([
        adminFetch<{ items: KnowledgeBase[] }>("/api/admin/knowledge-bases"),
        adminFetch<{ items: KnowledgeDocument[] }>("/api/admin/documents"),
      ]);
      setKnowledgeBases(kbData.items ?? []);
      setDocuments(docData.items ?? []);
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

  const createKb = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || busy) return;
    setBusy("create-kb");
    setError("");
    try {
      await adminFetch<KnowledgeBase>("/api/admin/knowledge-bases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          description: description.trim(),
          scope,
        }),
      });
      setName("");
      setDescription("");
      setScope("private");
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
    if (!uploadKbId || !uploadFileName || busy) return;
    setBusy("upload-doc");
    setError("");
    try {
      await adminFetch<KnowledgeDocument>("/api/admin/documents", {
        method: "POST",
        body: data,
      });
      form.reset();
      setUploadKbId("");
      setUploadFileName("");
      setToast("上传成功");
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "上传文档失败");
    } finally {
      setBusy("");
    }
  };

  const handleUploadFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setUploadFileName(file?.name ?? "");
  };

  const deleteDocument = async (id: string) => {
    if (!id || busy) return;
    const ok = window.confirm("确认删除这个文档？");
    if (!ok) return;
    setBusy(id);
    setError("");
    try {
      await adminFetch(`/api/admin/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "删除文档失败");
    } finally {
      setBusy("");
    }
  };

  const retryDocument = async (id: string) => {
    if (!id || busy) return;
    setBusy(id);
    setError("");
    try {
      await adminFetch(`/api/admin/documents/${encodeURIComponent(id)}/retry-kb`, {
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
    <section aria-label="知识库管理">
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
              onChange={(event) => setScope(event.target.value as "private" | "public")}
              aria-label="知识库范围"
            >
              <option value="private">private</option>
              <option value="public">public</option>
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
              disabled={!uploadKbId || !uploadFileName || !!busy}
            >
              上传文档
            </button>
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

      <DataTable
        title="知识库"
        columns={["名称", "范围", "状态", "更新时间"]}
        rows={knowledgeBases.map((kb) => [
          kb.name,
          kb.scope ?? "-",
          statusLabel(kb.status),
          formatDate(kb.updated_at),
        ])}
        empty="暂无知识库。"
      />

      <div className={styles.tableBlock}>
        <div className={styles.sectionTitle}>文档</div>
        <div className={`${styles.table} ${styles.documentTable}`}>
          <div className={`${styles.tableRow} ${styles.tableHead}`}>
            <div>标题</div>
            <div>解析</div>
            <div>KB 状态</div>
            <div>分块</div>
            <div>操作</div>
          </div>
          {documents.length > 0 ? (
            documents.map((doc) => (
              <div className={styles.tableRow} key={doc.id}>
                <div className={styles.ellipsis}>{doc.title || doc.id}</div>
                <div>{statusLabel(doc.parse_status)}</div>
                <div>{statusLabel(doc.kb_status)}</div>
                <div>{formatNumber(doc.chunk_count)}</div>
                <div className={styles.actionRow}>
                  {doc.kb_status === "failed" ? (
                    <button
                      className={styles.textBtn}
                      type="button"
                      disabled={!!busy}
                      onClick={() => void retryDocument(doc.id)}
                    >
                      重试
                    </button>
                  ) : null}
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
            <EmptyState text="暂无文档。" />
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
    try {
      const data = await adminFetch<{ items: SubscriptionPlan[] }>(
        "/api/admin/subscription-plans"
      );
      const next = data.items ?? [];
      next.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      setPlans(next);
    } catch (err) {
      setError((err as Error)?.message || "加载订阅计划失败");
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
    try {
      await adminFetch("/api/admin/subscription-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      form.reset();
      setCreateOpen(false);
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "创建计划失败");
    } finally {
      setBusy("");
    }
  };

  const togglePlan = async (plan: SubscriptionPlan) => {
    if (!plan.code || busy) return;
    const nextStatus = plan.status === "active" ? "inactive" : "active";
    setBusy(plan.code);
    setError("");
    try {
      await adminFetch(`/api/admin/subscription-plans/${encodeURIComponent(plan.code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "更新计划失败");
    } finally {
      setBusy("");
    }
  };

  return (
    <section aria-label="订阅计划管理">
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
    try {
      const data = await adminFetch<{ items: PaymentOrder[] }>(
        "/api/admin/billing/orders"
      );
      setOrders(data.items ?? []);
    } catch (err) {
      setOrders([]);
      setError((err as Error)?.message || "加载订单失败");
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

  const refund = async (orderNo: string, amount?: string, reason?: string) => {
    const id = orderNo.trim();
    if (!id || busy) return;
    setBusy(id);
    setError("");
    setMessage("");
    try {
      await adminFetch(`/api/admin/billing/orders/${encodeURIComponent(id)}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amount ? Number(amount) : 0,
          reason: reason?.trim() || "管理员退款",
        }),
      });
      setMessage("退款请求已提交");
      setManualOrderNo("");
      setManualAmount("");
      setManualReason("");
      await refresh();
    } catch (err) {
      setError((err as Error)?.message || "退款失败");
    } finally {
      setBusy("");
    }
  };

  return (
    <section aria-label="订单管理">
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

      <div className={styles.tableBlock}>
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
  title,
  columns,
  rows,
  empty,
}: {
  title: string;
  columns: string[];
  rows: string[][];
  empty: string;
}) {
  return (
    <div className={styles.tableBlock}>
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

  const panel = useMemo(() => {
    if (view === "knowledge") return <KnowledgePanel />;
    if (view === "plans") return <PlansPanel />;
    if (view === "orders") return <OrdersPanel />;
    return <MonitoringPanel />;
  }, [view]);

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
              <div className={styles.content} aria-label="内容区">
                <div className={styles.contentInner}>{panel}</div>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
