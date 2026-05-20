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

type Message = {
  id: string;
  sender: "user" | "ai";
  content: string;
  created_at?: string;
};

function formatDate(value: string) {
  if (!value) return "";
  if (value.startsWith("0001-01-01")) return "";
  return value.slice(0, 19).replace("T", " ");
}

export default function ArchivedClient({
  initialDisplayName,
  initialItems,
  archiveSupported = true,
}: {
  initialDisplayName: string;
  initialItems: Conversation[];
  archiveSupported?: boolean;
}) {
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [items, setItems] = useState<Conversation[]>(
    Array.isArray(initialItems) ? initialItems : []
  );
  const [selectedId, setSelectedId] = useState<string>(() => items[0]?.id ?? "");
  const [detail, setDetail] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const sortedItems = useMemo(() => {
    const next = [...items];
    next.sort((a, b) => {
      const da = a.last_message_at || a.updated_at || a.created_at;
      const db = b.last_message_at || b.updated_at || b.created_at;
      return da < db ? 1 : -1;
    });
    return next;
  }, [items]);

  useEffect(() => {
    if (!selectedId && sortedItems[0]?.id) setSelectedId(sortedItems[0].id);
  }, [selectedId, sortedItems]);

  const loadList = async () => {
    setError("");
    try {
      const response = await fetchWithUserAutoRefresh("/api/v1/chat/sessions?status=archived", {
        method: "GET",
      });
      const json = (await response.json().catch(() => null)) as
        | { code: number; message?: string; data?: { items?: Conversation[] } }
        | null;
      if (!response.ok || !json || json.code !== 0) {
        setError(json?.message || "获取归档对话失败");
        return;
      }
      const nextItems = Array.isArray(json.data?.items) ? json.data?.items ?? [] : [];
      setItems(nextItems);
      if (nextItems.length === 0) {
        setSelectedId("");
        setDetail(null);
        setMessages([]);
      } else if (!nextItems.some((it) => it.id === selectedId)) {
        setSelectedId(nextItems[0]?.id ?? "");
      }
    } catch {
      setError("网络错误，请稍后重试");
    }
  };

  const loadConversation = async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError("");
    setDetail(null);
    setMessages([]);

    try {
      const current = items.find((item) => item.id === id) ?? null;
      setDetail(current);

      const msgRes = await fetchWithUserAutoRefresh(
        `/api/v1/chat/sessions/${encodeURIComponent(id)}/messages`,
        { method: "GET" }
      );
      const msgJson = (await msgRes.json().catch(() => null)) as
        | { code: number; message?: string; data?: { items?: Array<Record<string, unknown>> } }
        | null;
      if (!msgRes.ok || !msgJson || msgJson.code !== 0) {
        setError(msgJson?.message || "获取消息失败");
        return;
      }
      const rows = Array.isArray(msgJson.data?.items) ? msgJson.data?.items ?? [] : [];
      const mapped = rows
        .map((it) => {
          const mid = typeof it.id === "string" ? it.id : `msg_${Math.random()}`;
          const senderType = typeof it.sender_type === "string" ? it.sender_type : "user";
          const sender: "user" | "ai" = senderType === "ai" ? "ai" : "user";
          const content = typeof it.content === "string" ? it.content : "";
          const createdAt = typeof it.created_at === "string" ? it.created_at : "";
          return { id: mid, sender, content, created_at: createdAt };
        })
        .filter((m) => !!m.content);
      setMessages(mapped);
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedId) return;
    void loadConversation(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!archiveSupported) {
    return (
      <div className={shell.frame}>
        <div className={shell.body}>
          <aside className={shell.sidebar} aria-label="侧边栏">
            <UserAvatarMenu displayName={initialDisplayName} isAdmin={false} />
          </aside>
          <main className={styles.stage}>
            <div className={styles.shell} aria-label="已归档对话">
              <header className={styles.topbar}>
                <div className={styles.topbarLeft}>
                  <button
                    className={styles.topbarBack}
                    type="button"
                    aria-label="返回首页"
                    onClick={() => router.push("/")}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M15 18 9 12l6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  <div className={styles.topbarTitle}>已归档</div>
                </div>
              </header>
              <div className={styles.empty}>当前后端版本暂不支持归档/反归档对话。</div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className={shell.frame}>
      {toast ? <div className={styles.toast}>{toast}</div> : null}
      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName={initialDisplayName} isAdmin={false} />
        </aside>

        <main className={styles.stage}>
          <div className={styles.shell} aria-label="已归档对话">
            <header className={styles.topbar}>
              <div className={styles.topbarLeft}>
                <button
                  className={styles.topbarBack}
                  type="button"
                  aria-label="返回首页"
                  onClick={() => router.push("/")}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M15 18 9 12l6-6"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <div className={styles.topbarTitle}>已归档</div>
              </div>

              <div className={styles.topbarRight}>
                <button
                  className={styles.refreshBtn}
                  type="button"
                  onClick={() => {
                    setToast("已刷新");
                    void loadList();
                  }}
                >
                  刷新
                </button>
              </div>
            </header>

            <div className={styles.layout}>
              <section className={styles.list} aria-label="归档对话列表">
                {error ? <div className={styles.empty}>{error}</div> : null}
                {sortedItems.length === 0 ? (
                  <div className={styles.empty}>暂无归档对话</div>
                ) : (
                  <div className={styles.listInner}>
                    {sortedItems.map((c) => {
                      const active = c.id === selectedId;
                      const dateRaw = c.last_message_at ?? c.updated_at ?? c.created_at ?? "";
                      const date = dateRaw ? dateRaw.slice(0, 10) : "";
                      return (
                        <button
                          key={c.id}
                          className={`${shell.modelOption} ${
                            active ? shell.modelOptionActive : ""
                          }`}
                          type="button"
                          onClick={() => setSelectedId(c.id)}
                        >
                          <span className={shell.modelText}>
                            <span className={shell.modelName}>{c.title || "未命名对话"}</span>
                            <span className={shell.modelDesc}>{`archived${date ? ` · ${date}` : ""}`}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className={styles.detail} aria-label="对话详情">
                {!selectedId ? (
                  <div className={styles.empty}>请选择左侧对话</div>
                ) : loading ? (
                  <div className={styles.empty}>加载中…</div>
                ) : detail ? (
                  <>
                    <div className={styles.detailHeader}>
                      <div className={styles.detailTitle}>{detail.title || "未命名对话"}</div>
                      <div className={styles.detailMeta}>
                        <span className={styles.pill}>状态：{detail.status}</span>
                        <span className={styles.pill}>
                          更新时间：{formatDate(detail.updated_at) || "-"}
                        </span>
                      </div>
                    </div>

                    <div className={shell.chatCard}>
                      <div className={shell.chatScroll}>
                        {messages.length === 0 ? (
                          <div className={shell.chatEmpty}>暂无消息</div>
                        ) : (
                          messages.map((m) => (
                            <div
                              key={m.id}
                              className={`${shell.msgRow} ${
                                m.sender === "user" ? shell.msgRowUser : shell.msgRowAi
                              }`}
                            >
                              <div
                                className={`${shell.msgBubble} ${
                                  m.sender === "user" ? shell.msgBubbleUser : shell.msgBubbleAi
                                }`}
                              >
                                {m.content}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className={styles.empty}>加载失败</div>
                )}
              </section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
