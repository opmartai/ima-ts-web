"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import BillingAnalyticsPanel from "../_components/BillingAnalyticsPanel";
import BillingOrdersPanel from "../_components/BillingOrdersPanel";
import BillingPanel from "../_components/BillingPanel";
import UserAvatarMenu from "../_components/UserAvatarMenu";
import shell from "../page.module.css";
import styles from "./page.module.css";

export default function SubscribeClient({
  initialDisplayName,
}: {
  initialDisplayName: string;
}) {
  const router = useRouter();
  const [view, setView] = useState<"plans" | "orders" | "analytics">("plans");

  return (
    <div className={shell.frame}>
      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName={initialDisplayName} isAdmin={false} />
        </aside>

        <main className={styles.stage}>
          <section className={styles.shell} aria-label="订阅">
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
                <div className={styles.topbarTitle}>订阅</div>
              </div>

              <div className={styles.topbarRight}>
                <span className={styles.pill}>计费</span>
                <span className={styles.pill}>通用支付</span>
              </div>
            </header>

            <div className={styles.layout}>
              <nav className={styles.side} aria-label="订阅导航">
                <button
                  className={`${styles.sideItem} ${
                    view === "plans" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("plans")}
                >
                  订阅方案
                </button>
                <button
                  className={`${styles.sideItem} ${
                    view === "orders" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("orders")}
                >
                  订单记录
                </button>
                <button
                  className={`${styles.sideItem} ${
                    view === "analytics" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("analytics")}
                >
                  订阅分析
                </button>
              </nav>

              <div className={styles.content} aria-label="内容区">
                <div className={styles.contentInner}>
                  {view === "plans" ? (
                    <BillingPanel />
                  ) : view === "orders" ? (
                    <BillingOrdersPanel />
                  ) : (
                    <BillingAnalyticsPanel
                      onViewOrders={() => setView("orders")}
                      onViewPlans={() => setView("plans")}
                    />
                  )}
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
