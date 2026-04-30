"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import shell from "../page.module.css";
import styles from "./page.module.css";
import UserAvatarMenu from "../_components/UserAvatarMenu";
import { fetchWithUserAutoRefresh } from "@/lib/clientAuth";

type Conversation = {
  id: string;
  title: string;
  status: "active" | "archived";
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
};

type View = "active" | "archived";

type HistoryItem = Conversation & {
  timeText: string;
  dateKey: string;
  dateText: string;
  preview: string;
  updatedText: string;
};

function cleanDate(value: string | null | undefined) {
  if (!value || value.startsWith("0001-01-01")) return "";
  return value;
}

function getConversationDate(item: Conversation) {
  return cleanDate(item.last_message_at) || cleanDate(item.updated_at) || item.created_at;
}

function formatDateGroup(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未知日期";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function formatDateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function truncate(value: string, maxLength = 56) {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
}

function normalizeItems(items: Conversation[], status: Conversation["status"]) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item.status === status)
    .filter((item) => !!item.id);
}

export default function HistoryClient({
  initialDisplayName,
  initialIsAdmin,
  initialItems,
  initialArchivedItems,
}: {
  initialDisplayName: string;
  initialIsAdmin: boolean;
  initialItems: Conversation[];
  initialArchivedItems: Conversation[];
}) {
  const router = useRouter();
  const [view, setView] = useState<View>("active");
  const [activeItems, setActiveItems] = useState<Conversation[]>(
    normalizeItems(initialItems, "active")
  );
  const [archivedItems, setArchivedItems] = useState<Conversation[]>(
    normalizeItems(initialArchivedItems, "archived")
  );
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [archivingId, setArchivingId] = useState("");
  const [unarchivingId, setUnarchivingId] = useState("");

  const currentItems = view === "active" ? activeItems : archivedItems;

  useEffect(() => {
    let cancelled = false;
    const loadPreviews = async () => {
      const pairs = await Promise.all(
        currentItems.slice(0, 60).map(async (item) => {
          try {
            const response = await fetchWithUserAutoRefresh(
              `/api/conversations/${encodeURIComponent(item.id)}/messages`,
              { method: "GET" }
            );
            const json = (await response.json().catch(() => null)) as
              | { code: number; data?: { items?: Array<Record<string, unknown>> } }
              | null;
            if (!response.ok || !json || json.code !== 0) return [item.id, ""] as const;
            const rows = Array.isArray(json.data?.items) ? json.data.items : [];
            const last = [...rows]
              .reverse()
              .find((row) => typeof row.content === "string");
            const content = typeof last?.content === "string" ? last.content : "";
            return [item.id, truncate(content)] as const;
          } catch {
            return [item.id, ""] as const;
          }
        })
      );
      if (cancelled) return;
      setPreviews((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    };

    void loadPreviews();
    return () => {
      cancelled = true;
    };
  }, [currentItems]);

  const grouped = useMemo(() => {
    const historyItems: HistoryItem[] = currentItems
      .map((item) => {
        const dateValue = getConversationDate(item);
        return {
          ...item,
          timeText: formatTime(dateValue),
          dateKey: formatDateKey(dateValue),
          dateText: formatDateGroup(dateValue),
          preview: previews[item.id] || "",
          updatedText: formatDateTime(item.updated_at) || "-",
        };
      })
      .sort((a, b) => {
        const left = new Date(getConversationDate(b)).getTime();
        const right = new Date(getConversationDate(a)).getTime();
        return left - right;
      });

    return historyItems.reduce<Array<{ key: string; title: string; items: HistoryItem[] }>>(
      (groups, item) => {
        const last = groups[groups.length - 1];
        if (last?.key === item.dateKey) {
          last.items.push(item);
          return groups;
        }
        groups.push({ key: item.dateKey, title: item.dateText, items: [item] });
        return groups;
      },
      []
    );
  }, [currentItems, previews]);

  const archiveConversation = async (item: Conversation) => {
    if (!item.id || archivingId) return;
    setArchivingId(item.id);
    setError("");

    try {
      const response = await fetchWithUserAutoRefresh(
        `/api/conversations/${encodeURIComponent(item.id)}/archive`,
        { method: "PATCH" }
      );
      const json = (await response.json().catch(() => null)) as
        | { code: number; message?: string; data?: Conversation }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        setError(json?.message || "归档失败");
        return;
      }

      const archived = json.data ? json.data : { ...item, status: "archived" as const };
      setActiveItems((prev) => prev.filter((row) => row.id !== item.id));
      setArchivedItems((prev) =>
        prev.some((row) => row.id === archived.id) ? prev : [archived, ...prev]
      );
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setArchivingId("");
    }
  };

  const unarchiveConversation = async (item: Conversation) => {
    if (!item.id || unarchivingId) return;
    setUnarchivingId(item.id);
    setError("");

    try {
      const response = await fetchWithUserAutoRefresh(
        `/api/conversations/${encodeURIComponent(item.id)}/unarchive`,
        { method: "PATCH" }
      );
      const json = (await response.json().catch(() => null)) as
        | { code: number; message?: string; data?: Conversation }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        const message = json?.message || "";
        if (response.status === 404 || message.includes("404")) {
          const active = { ...item, status: "active" as const };
          setArchivedItems((prev) => prev.filter((row) => row.id !== item.id));
          setActiveItems((prev) =>
            prev.some((row) => row.id === active.id) ? prev : [active, ...prev]
          );
          return;
        }
        setError(message || "取消归档失败");
        return;
      }

      const active = json.data ? json.data : { ...item, status: "active" as const };
      setArchivedItems((prev) => prev.filter((row) => row.id !== item.id));
      setActiveItems((prev) =>
        prev.some((row) => row.id === active.id) ? prev : [active, ...prev]
      );
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setUnarchivingId("");
    }
  };

  const pageTitle = view === "active" ? "历史对话" : "归档对话";
  const emptyText = view === "active" ? "暂无历史对话" : "暂无归档对话";

  return (
    <div className={shell.frame}>
      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName={initialDisplayName} isAdmin={initialIsAdmin} />
        </aside>

        <main className={styles.stage}>
          <section className={styles.shell} aria-label="历史记录">
            <header className={styles.topbar} aria-label="顶部栏">
              <div className={styles.topbarLeft}>
                <button
                  className={styles.topbarBack}
                  type="button"
                  aria-label="返回"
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
                <div className={styles.topbarTitle}>历史记录</div>
              </div>

              <div className={styles.topbarRight}>
                <span className={styles.pill}>{pageTitle}</span>
              </div>
            </header>

            <div className={styles.layout}>
              <nav className={styles.side} aria-label="历史记录导航">
                <button
                  className={`${styles.sideItem} ${
                    view === "active" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("active")}
                >
                  历史对话
                </button>
                <button
                  className={`${styles.sideItem} ${
                    view === "archived" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("archived")}
                >
                  归档对话
                </button>
              </nav>

              <section className={styles.content} aria-label={`${pageTitle}列表`}>
                <div className={styles.contentInner}>
                  <div className={styles.listHeader}>
                    <h1 className={styles.listTitle}>{pageTitle}</h1>
                    <p className={styles.listHint}>为你保留最近90天历史记录</p>
                  </div>

                  {error ? <div className={styles.error}>{error}</div> : null}

                  <div className={styles.historyCard}>
                    {grouped.length === 0 ? (
                      <div className={styles.empty}>{emptyText}</div>
                    ) : (
                      grouped.map((group) => (
                        <section className={styles.dateGroup} key={group.key}>
                          <h2 className={styles.dateTitle}>{group.title}</h2>
                          <div className={styles.rows}>
                            {group.items.map((item) => (
                              <div className={styles.historyRowWrap} key={item.id}>
                                <button
                                  className={styles.historyRow}
                                  type="button"
                                  onClick={() =>
                                    router.push(
                                      `/?conversationID=${encodeURIComponent(item.id)}`
                                    )
                                  }
                                >
                                  <div className={styles.time}>{item.timeText}</div>
                                  <div className={styles.rowIcon} aria-hidden="true">
                                    <svg
                                      width="18"
                                      height="18"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                    >
                                      <path
                                        d="M7.5 18.5 5 21V6.5C5 5.4 5.9 4.5 7 4.5h10c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2H9.25L7.5 18.5Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </div>
                                  <div className={styles.rowText}>
                                    <div className={styles.rowTitle}>
                                      {item.title || "未命名对话"}
                                    </div>
                                    <div className={styles.preview}>
                                      {item.preview || "暂无消息内容"}
                                    </div>
                                    <div className={styles.rowMeta}>
                                      <span>状态：{item.status}</span>
                                      <span>更新时间：{item.updatedText}</span>
                                    </div>
                                  </div>
                                </button>

                                {view === "active" ? (
                                  <button
                                    className={styles.archiveBtn}
                                    type="button"
                                    aria-label="归档对话"
                                    disabled={archivingId === item.id}
                                    onClick={() => void archiveConversation(item)}
                                  >
                                    <svg
                                      width="18"
                                      height="18"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      aria-hidden="true"
                                    >
                                      <path
                                        d="M5 8h14v10.5c0 .8-.7 1.5-1.5 1.5h-11c-.8 0-1.5-.7-1.5-1.5V8Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinejoin="round"
                                      />
                                      <path
                                        d="M4 4h16v4H4V4Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinejoin="round"
                                      />
                                      <path
                                        d="M9 12h6"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinecap="round"
                                      />
                                    </svg>
                                  </button>
                                ) : (
                                  <button
                                    className={styles.archiveBtn}
                                    type="button"
                                    aria-label="取消归档"
                                    title="取消归档"
                                    disabled={unarchivingId === item.id}
                                    onClick={() => void unarchiveConversation(item)}
                                  >
                                    <svg
                                      width="18"
                                      height="18"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      aria-hidden="true"
                                    >
                                      <path
                                        d="M5 8h14v10.5c0 .8-.7 1.5-1.5 1.5h-11c-.8 0-1.5-.7-1.5-1.5V8Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinejoin="round"
                                      />
                                      <path
                                        d="M4 4h16v4H4V4Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      ))
                    )}
                  </div>
                </div>
              </section>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
