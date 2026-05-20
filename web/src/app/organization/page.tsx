import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import UserAvatarMenu from "../_components/UserAvatarMenu";
import shell from "../page.module.css";
import styles from "./page.module.css";

export default async function OrganizationPage() {
  const cookieStore = await cookies();
  const isUser = cookieStore.get("ima_auth")?.value === "1";
  if (!isUser) redirect("/?auth=user");
  const displayName = cookieStore.get("ima_user_display_name")?.value ?? "用户";

  return (
    <div className={shell.frame}>
      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName={displayName} isAdmin={false} />
        </aside>
        <main className={styles.stage}>
          <section className={styles.shell} aria-label="组织设置">
            <header className={styles.topbar} aria-label="顶部栏">
              <div className={styles.topbarTitle}>组织设置</div>
            </header>
            <div className={styles.layout}>
              <div className={styles.content}>
                <section className={styles.contentInner} aria-label="组织暂不可用">
                  <h1 className={styles.sectionTitle}>组织功能暂不可用</h1>
                  <p className={styles.hint}>当前接口清单未开放组织管理能力。</p>
                </section>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
