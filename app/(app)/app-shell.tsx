"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Settings, LogOut } from "lucide-react";
import { usePathname } from "next/navigation";
import { THEME_TRANSITION_MS, ThemeIcon, useAuthTheme } from "../(auth)/auth-theme";
import { AdminMenuLinks, AppNavigation } from "./navigation";
import { ToastProvider } from "@/components/toast-provider";
import { ConfirmProvider } from "@/components/confirm-provider";
import styles from "./app-shell.module.css";

export function AppShell({ children, fullName, avatarVersion, role, signOut }: {
  children: ReactNode;
  fullName: string;
  avatarVersion: string | null;
  role: "admin" | "staff" | "secretary";
  signOut: () => Promise<void>;
}) {
  const isAdmin = role === "admin";
  const roleLabel = role === "admin" ? "Admin" : role === "secretary" ? "Secretary" : "Staff";
  const { theme, toggleTheme } = useAuthTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuCloseTimer = useRef<number | null>(null);
  const pathname = usePathname();
  const contentRef = useRef<HTMLDivElement>(null);
  const previousPathname = useRef<string | null>(null);

  useLayoutEffect(() => {
    const routeChanged = previousPathname.current !== pathname;
    previousPathname.current = pathname;
    const content = contentRef.current;
    if (!content) return;

    let clearTimer: number | undefined;
    let frame: number | undefined;
    let pendingReveal = routeChanged;
    let loadingVisible = Boolean(content.querySelector("[data-route-loading]"));

    function reveal() {
      if (!content || !content.firstElementChild || !pendingReveal || content.querySelector("[data-route-loading]")) return;
      pendingReveal = false;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      content.removeAttribute("data-route-entering");
      void content.offsetWidth;
      content.setAttribute("data-route-entering", "");
      clearTimer = window.setTimeout(() => content.removeAttribute("data-route-entering"), 220);
    }

    const observer = new MutationObserver(() => {
      const hasLoading = Boolean(content.querySelector("[data-route-loading]"));
      if (hasLoading) {
        loadingVisible = true;
        pendingReveal = true;
        content.removeAttribute("data-route-entering");
        return;
      }
      if (loadingVisible) {
        loadingVisible = false;
        frame = window.requestAnimationFrame(reveal);
      } else if (pendingReveal) {
        frame = window.requestAnimationFrame(reveal);
      }
    });

    observer.observe(content, { childList: true, subtree: true });
    if (routeChanged) {
      frame = window.requestAnimationFrame(reveal);
    }
    return () => {
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (clearTimer !== undefined) window.clearTimeout(clearTimer);
      content.removeAttribute("data-route-entering");
      previousPathname.current = null;
    };
  }, [pathname]);

  useEffect(() => {
    function closeOnOutside(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && menuRef.current?.contains(document.activeElement)) {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMenuOpen(false));
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  useEffect(() => () => {
    if (menuCloseTimer.current) window.clearTimeout(menuCloseTimer.current);
  }, []);

  function toggleMenuTheme() {
    toggleTheme();
    if (menuCloseTimer.current) window.clearTimeout(menuCloseTimer.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMenuOpen(false);
    } else {
      menuCloseTimer.current = window.setTimeout(() => {
        setMenuOpen(false);
        menuCloseTimer.current = null;
      }, THEME_TRANSITION_MS);
    }
  }

  return (
    <ToastProvider>
      <div className={styles.shell} data-theme={theme}>
      <ConfirmProvider>
      <header className={styles.header}>
        <div className={styles.identity}>
          <span className={styles.logoWrap}>
            <Image className={styles.logo} src="/auth/hlt-logo.png" alt="" width={34} height={34} />
          </span>
          <span className={styles.brand}>HLT<br />CareTracker</span>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.profile}>
            <span className={styles.profileText}><strong title={fullName}>{fullName}</strong><small>{roleLabel}</small></span>
            <Image className={styles.avatar} src={avatarVersion ? `/api/profile-picture?v=${encodeURIComponent(avatarVersion)}` : "/auth/shell-avatar.svg"} alt="" width={42} height={42} unoptimized={Boolean(avatarVersion)} />
          </div>
          <span className={styles.headerDivider} aria-hidden="true"><Image src="/auth/shell-divider.svg" alt="" width={59} height={1} /></span>
          <button type="button" className={styles.themeButton} onClick={toggleTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
            <ThemeIcon theme={theme} />
          </button>
          <div className={styles.menuWrap} ref={menuRef}>
            <button ref={menuButtonRef} type="button" className={styles.menuButton} aria-label="Open profile menu" aria-expanded={menuOpen} aria-controls={menuOpen ? "profile-menu" : undefined} onClick={() => setMenuOpen((open) => !open)} title="Profile menu">
              <Settings aria-hidden="true" size={20} />
            </button>
            {menuOpen && (
              <div id="profile-menu" className={styles.profileMenu}>
                <p className={styles.menuHeading}>{fullName}<span>{roleLabel}</span></p>
                <button type="button" className={styles.menuItem} onClick={toggleMenuTheme}>
                  <ThemeIcon theme={theme} />
                  Switch to {theme === "dark" ? "light" : "dark"} theme
                </button>
                {!isAdmin && <Link href="/settings" className={styles.menuItem} onClick={() => setMenuOpen(false)}><Settings aria-hidden="true" size={18} />Settings</Link>}
                {isAdmin && <><p className={styles.menuSection}>Admin</p><AdminMenuLinks onNavigate={() => setMenuOpen(false)} /></>}
                <form action={signOut}><button type="submit" className={styles.menuItem}><LogOut aria-hidden="true" size={18} />Sign out</button></form>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.railDock} data-expanded={sidebarOpen ? "true" : undefined}>
          <AppNavigation variant="rail" isAdmin={isAdmin} isStaff={role === "staff"} expanded={sidebarOpen} />
          <button type="button" className={styles.railToggle} onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"} aria-expanded={sidebarOpen} aria-controls="desktop-sidebar-navigation" title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}>
            {sidebarOpen ? <ChevronLeft aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />}
          </button>
        </div>
        <div className={styles.workspace}><div ref={contentRef} className={styles.content}>{children}</div></div>
      </div>
      <AppNavigation variant="mobile" isAdmin={isAdmin} isStaff={role === "staff"} />
      </ConfirmProvider>
      </div>
    </ToastProvider>
  );
}
