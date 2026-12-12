"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { useShortcuts } from "@/components/shortcuts/ShortcutsProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import { ApiError } from "@/lib/api";

type TopHeaderProps = {
  onMenuClick: () => void;
};

export default function TopHeader({ onMenuClick }: TopHeaderProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { openHelp } = useShortcuts();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    setLogoutError(null);
    setLoggingOut(true);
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

  return (
    <header className="sticky top-0 z-50 flex h-12 items-center border-b border-aws-squid-ink-dark bg-aws-squid-ink text-aws-header-text">
      <div className="flex h-full w-full items-center gap-3 px-3 sm:px-4">
        <button
          type="button"
          onClick={onMenuClick}
          className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/20 text-white lg:hidden"
          aria-label="Open navigation menu"
        >
          <span className="flex flex-col gap-1" aria-hidden="true">
            <span className="block h-0.5 w-4 bg-current" />
            <span className="block h-0.5 w-4 bg-current" />
            <span className="block h-0.5 w-4 bg-current" />
          </span>
        </button>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="text-sm font-semibold tracking-wide text-white">
            AWS
          </span>
          <span className="hidden h-4 w-px bg-aws-content/25 sm:block" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">Route 53</p>
            <p className="hidden truncate text-[11px] text-aws-header-text sm:block">
              Scalable Domain Name System
            </p>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2 text-xs sm:gap-3">
          <div className="hidden text-right md:block">
            <p className="text-[11px] uppercase tracking-wide text-aws-header-text">
              Region
            </p>
            <p className="font-medium text-white">Global</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-wide text-aws-header-text">
              Account
            </p>
            <p className="max-w-[160px] truncate font-medium text-white">
              {user?.email ?? "Signed out"}
            </p>
            {logoutError ? (
              <p className="max-w-[160px] truncate text-[10px] text-red-300">
                {logoutError}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded border border-white/25 px-2.5 py-1.5 text-xs font-medium text-white hover:border-aws-orange hover:text-aws-orange"
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          <button
            type="button"
            onClick={openHelp}
            className="hidden rounded border border-white/25 px-2.5 py-1.5 text-xs font-medium text-white hover:border-aws-orange hover:text-aws-orange sm:inline-flex"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
          >
            ?
          </button>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="rounded border border-white/25 px-2.5 py-1.5 text-xs font-medium text-white hover:border-aws-orange hover:text-aws-orange disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loggingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </div>
    </header>
  );
}
