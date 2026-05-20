"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  const [open, setOpen] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState<"up" | "down">("down");
  const [loggingOut, setLoggingOut] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const userName = isAdmin ? "管理员" : displayName || "用户";

  // 菜单打开时，让祖先 sidebar 的 overflow 变为 visible，这样 position:absolute 的菜单就不会被裁剪
  useEffect(() => {
    if (!open) return;
    const sidebar = wrapRef.current?.closest(`.${shell.sidebar}`) as HTMLElement | null;
    if (!sidebar) return;
    sidebar.style.overflow = "visible";
    return () => {
      sidebar.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const updatePlacement = () => {
      const anchor = wrapRef.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;

      const anchorRect = anchor.getBoundingClientRect();
      const menuHeight = Math.min(menu.scrollHeight, window.innerHeight - 32);
      const spaceBelow = window.innerHeight - anchorRect.top;
      const spaceAbove = anchorRect.bottom;

      if (spaceBelow >= menuHeight + 12 || spaceBelow >= spaceAbove) {
        setMenuPlacement("down");
      } else {
        setMenuPlacement("up");
      }
    };

    const rafId = window.requestAnimationFrame(updatePlacement);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (wrapRef.current?.contains(target)) return;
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
    const url = "/api/v1/auth/logout";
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
          <div
            ref={menuRef}
            className={shell.avatarMenu}
            role="menu"
            aria-label="用户菜单"
            style={
              menuPlacement === "down"
                ? { top: 0, bottom: "auto" }
                : { bottom: 0, top: "auto" }
            }
          >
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
                  ["knowledge", "知识库管理"],
                  ["authorization", "管理授权"],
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
              </>
            ) : null}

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
    </div>
  );
}
