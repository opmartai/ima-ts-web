"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { clearLocalApiCache } from "@/lib/clientAuth";
import shell from "../page.module.css";
import styles from "./page.module.css";
import UserAvatarMenu from "../_components/UserAvatarMenu";

export default function MeClient({
  initialDisplayName,
  initialNickname,
  initialEmail,
  initialAvatarUrl,
  isAdmin,
}: {
  initialDisplayName: string;
  initialNickname: string;
  initialEmail: string;
  initialAvatarUrl: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const displayName = initialNickname || initialEmail || (isAdmin ? "管理员" : "用户");
  const avatarUrl = initialAvatarUrl || "/avatar.svg";

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await fetch(isAdmin ? "/api/admin/auth/logout" : "/api/auth/logout", {
      method: "POST",
    }).catch(() => null);
    clearLocalApiCache();
    router.refresh();
    window.location.assign(isAdmin ? "/?auth=admin" : "/");
  };

  return (
    <div className={shell.frame}>
      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName={initialDisplayName} isAdmin={isAdmin} />
        </aside>
        <main className={styles.stage}>
          <section className={styles.shell} aria-label="个人设置">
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
                <div className={styles.topbarTitle}>个人设置</div>
              </div>

              <div className={styles.topbarRight}>
                <span className={styles.pill}>{isAdmin ? "管理员" : "用户"}</span>
              </div>
            </header>

            <div className={styles.layout}>
              <nav className={styles.side} aria-label="个人设置导航">
                <button
                  className={`${styles.sideItem} ${styles.sideItemActive}`}
                  type="button"
                >
                  基本信息
                </button>
              </nav>

              <div className={styles.content}>
                <section className={styles.profile} aria-label="基本信息">
                  <h1 className={styles.title}>基本信息</h1>

                  <div className={styles.infoCard}>
                    <div className={styles.infoRow}>
                      <div className={styles.infoLabel}>头像</div>
                      <img className={styles.avatar} src={avatarUrl} alt="" />
                    </div>
                    <div className={styles.divider} aria-hidden="true" />
                    <div className={styles.infoRow}>
                      <div className={styles.infoLabel}>用户名</div>
                      <div className={styles.userValue}>
                        <span>{displayName}</span>
                      </div>
                    </div>
                    <div className={styles.divider} aria-hidden="true" />
                    <div className={styles.infoRow}>
                      <div className={styles.infoLabel}>注册邮箱</div>
                      <div className={styles.userValue}>
                        <span>{initialEmail || "-"}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    className={styles.logoutBtn}
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void logout()}
                  >
                    {loggingOut ? "正在退出..." : "退出登录"}
                  </button>
                </section>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
