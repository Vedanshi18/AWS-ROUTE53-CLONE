"use client";

import Link from "next/link";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlashbar } from "@/components/console/FlashbarProvider";
import { ALL_CONSOLE_LINKS } from "@/components/console/nav-config";
import { useShortcuts } from "@/components/shortcuts/ShortcutsProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import { ApiError } from "@/lib/api";

type TopHeaderProps = {
  onMenuClick: () => void;
};

type OpenMenu = "services" | "notifications" | "account" | null;

function HeaderIconButton({
  label,
  onClick,
  expanded,
  controls,
  children,
}: {
  label: string;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      aria-controls={controls}
      className="inline-flex h-8 min-w-8 items-center justify-center gap-1.5 px-2 text-xs font-medium text-aws-header-text hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  );
}

export default function TopHeader({ onMenuClick }: TopHeaderProps) {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { openHelp } = useShortcuts();
  const { history } = useFlashbar();
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [menuPathname, setMenuPathname] = useState(pathname);
  const [consoleQuery, setConsoleQuery] = useState("");
  const rootRef = useRef<HTMLElement>(null);
  const servicesId = useId();
  const notificationsId = useId();
  const accountId = useId();

  if (pathname !== menuPathname) {
    setMenuPathname(pathname);
    setOpenMenu(null);
  }

  useEffect(() => {
    if (!openMenu) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu]);

  function toggleMenu(menu: OpenMenu) {
    setOpenMenu((current) => (current === menu ? null : menu));
  }

  function focusPageSearch() {
    const search = document.querySelector<HTMLInputElement>(
      "[data-shortcut-search]"
    );
    if (search && !search.disabled) {
      search.focus();
      search.select();
      return true;
    }
    return false;
  }

  function handleConsoleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = consoleQuery.trim().toLowerCase();

    if (query) {
      const match = ALL_CONSOLE_LINKS.find(
        (item) =>
          item.label.toLowerCase().includes(query) ||
          item.href.toLowerCase().includes(query)
      );
      if (match) {
        setConsoleQuery("");
        setOpenMenu(null);
        router.push(match.href);
        return;
      }
    }

    if (focusPageSearch()) {
      setOpenMenu(null);
      return;
    }

    setOpenMenu(null);
    router.push("/hosted-zones");
  }

  async function handleLogout() {
    setLogoutError(null);
    setLoggingOut(true);
    setOpenMenu(null);
    try {
      await logout();
      router.replace("/login");
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.detail
          : "Logout failed. Please try again.";
      setLogoutError(message);
    } finally {
      setLoggingOut(false);
    }
  }

  const unreadCount = history.length;

  return (
    <header
      ref={rootRef}
      className="sticky top-0 z-50 border-b border-black/40 bg-aws-squid-ink text-aws-header-text"
    >
      <div className="flex h-10 w-full items-center gap-1 px-2 sm:px-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="inline-flex h-8 w-8 items-center justify-center text-white hover:bg-white/10 lg:hidden"
          aria-label="Open navigation menu"
        >
          <span className="flex flex-col gap-1" aria-hidden="true">
            <span className="block h-0.5 w-4 bg-current" />
            <span className="block h-0.5 w-4 bg-current" />
            <span className="block h-0.5 w-4 bg-current" />
          </span>
        </button>

        <Link
          href="/"
          className="inline-flex h-8 items-center gap-2 px-2 text-white hover:bg-white/10"
          aria-label="Amazon Route 53 home"
        >
          <span className="text-sm font-bold tracking-wide">aws</span>
          <span className="hidden h-4 w-px bg-white/25 sm:block" aria-hidden="true" />
          <span className="hidden text-sm font-medium sm:inline">Route 53</span>
        </Link>

        <div className="relative">
          <HeaderIconButton
            label="Services"
            onClick={() => toggleMenu("services")}
            expanded={openMenu === "services"}
            controls={servicesId}
          >
            <span className="hidden sm:inline">Services</span>
            <span aria-hidden="true" className="text-[10px]">
              ▾
            </span>
          </HeaderIconButton>
          {openMenu === "services" ? (
            <div
              id={servicesId}
              role="menu"
              aria-label="Services"
              className="absolute top-full left-0 z-50 mt-1 w-64 border border-aws-sidebar-border bg-aws-content text-aws-text shadow-lg"
            >
              <div className="border-b border-aws-sidebar-border px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-aws-text-secondary">
                  Route 53
                </p>
              </div>
              <ul className="max-h-80 overflow-y-auto py-1">
                {ALL_CONSOLE_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      role="menuitem"
                      onClick={() => setOpenMenu(null)}
                      className="block px-3 py-2 text-sm text-aws-text hover:bg-aws-nav-hover-bg"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <form
          onSubmit={handleConsoleSearch}
          className="ml-1 hidden min-w-0 flex-1 md:block md:max-w-md lg:max-w-lg"
        >
          <label className="sr-only" htmlFor="console-search">
            Search console
          </label>
          <div className="flex h-8 items-stretch overflow-hidden border border-white/25 bg-aws-squid-ink-dark focus-within:border-aws-orange">
            <input
              id="console-search"
              type="search"
              value={consoleQuery}
              onChange={(event) => setConsoleQuery(event.target.value)}
              placeholder="Search Route 53 pages or focus table search"
              className="min-w-0 flex-1 bg-transparent px-2 text-sm text-white outline-none placeholder:text-aws-header-text"
            />
            <button
              type="submit"
              className="border-l border-white/25 px-3 text-xs font-semibold text-white hover:bg-white/10"
            >
              Search
            </button>
          </div>
        </form>

        <div className="ml-auto flex items-center gap-0.5">
          <div className="relative">
            <HeaderIconButton
              label="Notifications"
              onClick={() => toggleMenu("notifications")}
              expanded={openMenu === "notifications"}
              controls={notificationsId}
            >
              <span aria-hidden="true" className="text-sm font-semibold">
                Alerts
              </span>
              {unreadCount > 0 ? (
                <span className="bg-aws-orange px-1 text-[10px] font-bold text-black">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </HeaderIconButton>
            {openMenu === "notifications" ? (
              <div
                id={notificationsId}
                role="dialog"
                aria-label="Notifications"
                className="absolute top-full right-0 z-50 mt-1 w-80 border border-aws-sidebar-border bg-aws-content text-aws-text shadow-lg"
              >
                <div className="border-b border-aws-sidebar-border px-3 py-2">
                  <p className="text-sm font-semibold text-aws-text">
                    Notifications
                  </p>
                </div>
                {history.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-aws-text-secondary">
                    No notifications yet. Success and error messages from this
                    console session appear here.
                  </p>
                ) : (
                  <ul className="max-h-72 overflow-y-auto">
                    {history.map((item) => (
                      <li
                        key={item.id}
                        className="border-b border-aws-sidebar-border px-3 py-2 last:border-b-0"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-aws-text-secondary">
                          {item.type}
                        </p>
                        <p className="mt-0.5 text-sm text-aws-text">{item.text}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>

          <HeaderIconButton
            label="Keyboard shortcuts help"
            onClick={() => {
              setOpenMenu(null);
              openHelp();
            }}
          >
            <span className="hidden sm:inline">Help</span>
            <span aria-hidden="true">?</span>
          </HeaderIconButton>

          <div className="hidden items-center px-2 text-right md:flex">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-aws-header-text">
                Region
              </p>
              <p className="text-xs font-medium text-white">Global</p>
            </div>
          </div>

          <div className="relative">
            <HeaderIconButton
              label="Account menu"
              onClick={() => toggleMenu("account")}
              expanded={openMenu === "account"}
              controls={accountId}
            >
              <span className="max-w-[140px] truncate text-xs text-white">
                {user?.email ?? "Account"}
              </span>
              <span aria-hidden="true" className="text-[10px]">
                ▾
              </span>
            </HeaderIconButton>
            {openMenu === "account" ? (
              <div
                id={accountId}
                role="menu"
                aria-label="Account"
                className="absolute top-full right-0 z-50 mt-1 w-64 border border-aws-sidebar-border bg-aws-content text-aws-text shadow-lg"
              >
                <div className="border-b border-aws-sidebar-border px-3 py-2">
                  <p className="text-xs text-aws-text-secondary">Signed in as</p>
                  <p className="truncate text-sm font-semibold text-aws-text">
                    {user?.email ?? "Unknown"}
                  </p>
                </div>
                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setTheme(theme === "dark" ? "light" : "dark");
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-aws-nav-hover-bg"
                  >
                    <span>Theme</span>
                    <span className="text-aws-text-secondary">
                      {theme === "dark" ? "Dark" : "Light"}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      openHelp();
                    }}
                    className="flex w-full px-3 py-2 text-left text-sm hover:bg-aws-nav-hover-bg"
                  >
                    Keyboard shortcuts
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    disabled={loggingOut}
                    className="flex w-full px-3 py-2 text-left text-sm text-aws-danger-text hover:bg-aws-nav-hover-bg disabled:opacity-60"
                  >
                    {loggingOut ? "Signing out…" : "Sign out"}
                  </button>
                </div>
                {logoutError ? (
                  <p className="border-t border-aws-sidebar-border px-3 py-2 text-xs text-aws-danger-text">
                    {logoutError}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
