"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import shell from "../page.module.css";
import styles from "./page.module.css";
import { fetchWithUserAutoRefresh } from "@/lib/clientAuth";
import UserAvatarMenu from "../_components/UserAvatarMenu";

type Organization = {
  id: string;
  owner_user_id: string;
  name: string;
  industry: string | null;
  amazon_site: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

type OrganizationMember = {
  id: string;
  organization_id: string;
  user_id: string;
  role: "owner" | "admin" | "member";
  status: string;
  joined_at: string;
  created_at: string;
  updated_at: string;
};

function normalizeSite(value: string) {
  return value.trim().toUpperCase();
}

export default function OrganizationClient({
  initialDisplayName,
  initialOrganization,
  initialSelfMember,
  initialMembers,
}: {
  initialDisplayName: string;
  initialOrganization: Organization;
  initialSelfMember: OrganizationMember;
  initialMembers: OrganizationMember[];
}) {
  const router = useRouter();
  const [organization, setOrganization] = useState(initialOrganization);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [name, setName] = useState(initialOrganization.name ?? "");
  const [industry, setIndustry] = useState(initialOrganization.industry ?? "");
  const [amazonSite, setAmazonSite] = useState(
    initialOrganization.amazon_site ?? ""
  );
  const [view, setView] = useState<"org" | "members">("org");
  const [memberItems, setMemberItems] = useState(initialMembers);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);

  const members = useMemo(() => {
    const items = Array.isArray(memberItems) ? [...memberItems] : [];
    items.sort((a, b) => (a.joined_at < b.joined_at ? -1 : 1));
    return items;
  }, [memberItems]);

  const canSave =
    name.trim().length > 0 &&
    (name.trim() !== (organization.name ?? "").trim() ||
      industry.trim() !== (organization.industry ?? "").trim() ||
      normalizeSite(amazonSite) !== normalizeSite(organization.amazon_site ?? ""));

  const saveLabel = saving ? "保存中…" : canSave ? "保存" : "无改动";

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setToast("");
    try {
      const payload: { name?: string; industry?: string; amazon_site?: string } = {};
      const nextName = name.trim();
      const nextIndustry = industry.trim();
      const nextSite = normalizeSite(amazonSite);
      if (nextName) payload.name = nextName;
      payload.industry = nextIndustry || undefined;
      payload.amazon_site = nextSite || undefined;

      const response = await fetchWithUserAutoRefresh("/api/organizations/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await response.json().catch(() => null)) as
        | { code: number; message?: string; data?: Organization }
        | null;

      if (!response.ok || !json || json.code !== 0 || !json.data) {
        if (response.status === 401) {
          router.replace("/?auth=user");
          return;
        }
        setToast(json?.message || "保存失败");
        return;
      }

      setOrganization(json.data);
      setToast("已保存");
      setName(json.data.name ?? "");
      setIndustry(json.data.industry ?? "");
      setAmazonSite(json.data.amazon_site ?? "");
      window.setTimeout(() => setToast(""), 2000);
    } catch {
      setToast("网络错误，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  const parseApiResponse = async <T,>(response: Response) => {
    const json = (await response.json().catch(() => null)) as
      | { code: number; message?: string; data?: T }
      | null;
    if (!response.ok || !json || json.code !== 0) {
      throw new Error(json?.message || "请求失败");
    }
    return json.data as T;
  };

  const inviteMember = async () => {
    const email = inviteEmail.trim();
    if (!email || inviting) return;
    setInviting(true);
    setToast("");
    try {
      const response = await fetchWithUserAutoRefresh(
        "/api/organizations/current/members",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, role: "member" }),
        }
      );
      const member = await parseApiResponse<OrganizationMember>(response);
      setMemberItems((prev) => [member, ...prev]);
      setInviteEmail("");
      setToast("邀请已发送");
      window.setTimeout(() => setToast(""), 2000);
    } catch (err) {
      setToast((err as Error)?.message || "邀请失败");
    } finally {
      setInviting(false);
    }
  };

  return (
    <div className={shell.frame}>
      {toast ? <div className={styles.toast}>{toast}</div> : null}

      <div className={shell.body}>
        <aside className={shell.sidebar} aria-label="侧边栏">
          <UserAvatarMenu displayName={initialDisplayName} isAdmin={false} />
        </aside>

        <main className={styles.stage}>
          <section className={styles.shell} aria-label="组织设置">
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
                <div className={styles.topbarTitle}>组织设置</div>
              </div>

              <div className={styles.topbarRight}>
                <span className={styles.pill}>角色：{initialSelfMember.role}</span>
                <span className={styles.pill}>状态：{organization.status}</span>
              </div>
            </header>

            <div className={styles.layout}>
              <nav className={styles.side} aria-label="组织导航">
                <button
                  className={`${styles.sideItem} ${
                    view === "org" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("org")}
                >
                  组织信息
                </button>
                <button
                  className={`${styles.sideItem} ${
                    view === "members" ? styles.sideItemActive : ""
                  }`}
                  type="button"
                  onClick={() => setView("members")}
                >
                  组织成员
                </button>
              </nav>

              <div className={styles.content} aria-label="内容区">
                <div className={styles.contentInner}>
                  {view === "org" ? (
                    <>
                      <div className={styles.sectionTitle}>当前组织</div>
                      <div className={styles.orgGrid} aria-label="当前组织信息">
                        <div className={styles.orgItem}>
                          <div className={styles.orgItemLabel}>组织名称</div>
                          <div className={styles.orgItemValue}>{organization.name}</div>
                        </div>
                        <div className={styles.orgItem}>
                          <div className={styles.orgItemLabel}>行业</div>
                          <div className={styles.orgItemValue}>
                            {organization.industry || "—"}
                          </div>
                        </div>
                        <div className={styles.orgItem}>
                          <div className={styles.orgItemLabel}>亚马逊站点</div>
                          <div className={styles.orgItemValue}>
                            {organization.amazon_site || "—"}
                          </div>
                        </div>
                      </div>

                      <div className={styles.sectionTitle}>编辑组织信息</div>
                      <div className={styles.formCard}>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>组织名称</span>
                          <input
                            className={styles.input}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="例如 My Store"
                          />
                        </label>

                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>行业</span>
                          <input
                            className={styles.input}
                            value={industry}
                            onChange={(e) => setIndustry(e.target.value)}
                            placeholder="例如 Electronics"
                          />
                        </label>

                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>亚马逊站点</span>
                          <input
                            className={styles.input}
                            value={amazonSite}
                            onChange={(e) => setAmazonSite(e.target.value)}
                            placeholder="US / UK / DE / JP"
                          />
                        </label>

                        <button
                          className={`${styles.primaryBtn} ${
                            canSave ? styles.primaryBtnActive : ""
                          }`}
                          type="button"
                          disabled={!canSave || saving}
                          onClick={() => void save()}
                        >
                          {saveLabel}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className={styles.sectionTitle}>邀请成员</div>
                      <div className={styles.inviteCard}>
                        <input
                          className={styles.inviteInput}
                          value={inviteEmail}
                          onChange={(event) => setInviteEmail(event.target.value)}
                          placeholder="成员邮箱"
                          type="email"
                        />
                        <button
                          className={`${styles.primaryBtn} ${
                            inviteEmail.trim() ? styles.primaryBtnActive : ""
                          }`}
                          type="button"
                          disabled={!inviteEmail.trim() || inviting}
                          onClick={() => void inviteMember()}
                        >
                          {inviting ? "邀请中…" : "邀请成员"}
                        </button>
                      </div>

                      <div className={styles.sectionTitle}>组织成员</div>
                      <div className={styles.table}>
                        <div className={`${styles.row} ${styles.rowHead}`}>
                          <div>成员 ID</div>
                          <div>角色</div>
                          <div>状态</div>
                          <div>加入时间</div>
                        </div>
                        {members.map((member) => (
                          <div className={styles.row} key={member.id}>
                            <div
                              className={`${styles.mono} ${styles.ellipsis}`}
                              title={member.id}
                            >
                              {member.id}
                            </div>
                            <div>{member.role}</div>
                            <div>{member.status}</div>
                            <div
                              className={`${styles.mono} ${styles.ellipsis}`}
                              title={member.joined_at}
                            >
                              {member.joined_at
                                ?.slice?.(0, 19)
                                ?.replace?.("T", " ") ?? member.joined_at}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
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
