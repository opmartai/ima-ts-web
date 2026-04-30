"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearLocalApiCache } from "@/lib/clientAuth";
import shell from "../page.module.css";

export default function UserAvatarMenu({
  displayName,
  isAdmin,
}: {
  displayName: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const userName = isAdmin ? "管理员" : displayName || "用户";
  const isHistory = pathname === "/history";

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && wrapRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setOpen(false);
    const url = isAdmin ? "/api/admin/auth/logout" : "/api/auth/logout";
    await fetch(url, { method: "POST" }).catch(() => null);
    clearLocalApiCache();
    router.refresh();
    window.location.assign(isAdmin ? "/?auth=admin" : "/");
  };

  return (
    <div className={shell.sidebarNav}>
      <div className={shell.avatarWrap} ref={wrapRef}>
        <button
          className={`${shell.avatarBtn} ${shell.avatarBtnLoggedIn}`}
          type="button"
          aria-label="用户头像"
          onClick={() => setOpen((v) => !v)}
        >
          <img className={shell.avatarImg} src="/avatar.svg" alt="" />
        </button>

        {open ? (
          <div className={shell.avatarMenu} role="menu" aria-label="用户菜单">
            <button
              className={shell.avatarMenuHeaderBtn}
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/me");
              }}
            >
              <img
                className={shell.avatarMenuAvatar}
                src="/avatar.svg"
                alt=""
                aria-hidden="true"
              />
              <div className={shell.avatarMenuName}>{userName}</div>
            </button>

            <div className={shell.avatarMenuDivider} aria-hidden="true" />

            {isAdmin ? (
              <>
                {[
                  ["monitoring", "监控与审计"],
                  ["knowledge", "知识库管理"],
                  ["plans", "订阅计划管理"],
                  ["orders", "订单管理"],
                ].map(([view, label]) => (
                  <button
                    className={shell.avatarMenuItem}
                    type="button"
                    role="menuitem"
                    key={view}
                    onClick={() => {
                      setOpen(false);
                      router.push(`/admin?view=${view}`);
                    }}
                  >
                    <svg
                      className={shell.avatarMenuItemIcon}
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

                <div className={shell.avatarMenuDivider} aria-hidden="true" />

                <button
                  className={shell.avatarMenuItem}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    router.push("/");
                  }}
                >
                  <svg
                    className={shell.avatarMenuItemIcon}
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 10.8 12 4l8 6.8V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.2Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>返回首页</span>
                </button>
              </>
            ) : (
              <>
                <button
                  className={shell.avatarMenuItem}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    router.push("/subscribe");
                  }}
                >
                  <svg
                    className={shell.avatarMenuItemIcon}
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
                  <span>订阅</span>
                </button>

                <button
                  className={shell.avatarMenuItem}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    router.push("/organization");
                  }}
                >
                  <svg
                    className={shell.avatarMenuItemIcon}
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M7 7.5a5 5 0 0 1 10 0v1.3H7V7.5Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M5.5 20v-7.2c0-.9.7-1.6 1.6-1.6h9.8c.9 0 1.6.7 1.6 1.6V20"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M9.2 14.2h5.6"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>组织</span>
                </button>

              </>
            )}

            <button
              className={`${shell.avatarMenuItem} ${shell.avatarMenuItemDanger}`}
              type="button"
              role="menuitem"
              disabled={loggingOut}
              onClick={() => void logout()}
            >
              <svg
                className={shell.avatarMenuItemIcon}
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
              <span>{loggingOut ? "正在退出..." : "退出"}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className={shell.sidebarSpacer} />
      <button
        className={`${shell.sidebarIconBtn} ${
          isHistory ? shell.sidebarIconBtnActive : ""
        }`}
        type="button"
        aria-label="历史记录"
        onClick={() => {
          setOpen(false);
          router.push("/history");
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 8v5l3 2"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4.7 12a7.3 7.3 0 1 0 2.1-5.15"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M4.8 5.1v3.8h3.8"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
