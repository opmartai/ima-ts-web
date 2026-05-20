"use client";

import { useRouter } from "next/navigation";
import UserAvatarMenu from "../_components/UserAvatarMenu";
import shell from "../page.module.css";
import styles from "./page.module.css";

export default function SubscribeClient({
  initialDisplayName,
}: {
  initialDisplayName: string;
}) {
  const router = useRouter();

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
                <button className={`${styles.sideItem} ${styles.sideItemActive}`} type="button">
                  订阅
                </button>
              </nav>

              <div className={styles.content} aria-label="内容区">
                <div className={styles.contentInner}>
                  <section className={styles.emptyPanel} aria-label="订阅暂不可用">
                    <h1 className={styles.title}>订阅暂不可用</h1>
                    <p className={styles.subtitle}>当前接口清单未开放订阅和订单能力。</p>
                  </section>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
