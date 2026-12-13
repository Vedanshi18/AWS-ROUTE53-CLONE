"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";

type AuthGuardProps = {
  children: React.ReactNode;
  mode: "requireAuth" | "requireGuest";
};

/**
 * Always keeps `{children}` in the React tree so Next.js instant-navigation
 * validation can reach nested route segments. Auth UI is shown as an overlay
 * while session status is unresolved or a redirect is in progress.
 */
export default function AuthGuard({ children, mode }: AuthGuardProps) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "loading") {
      return;
    }

    if (mode === "requireAuth" && status === "unauthenticated") {
      router.replace("/login");
      return;
    }

    if (mode === "requireGuest" && status === "authenticated") {
      router.replace("/");
    }
  }, [mode, pathname, router, status]);

  const allowChildren =
    (mode === "requireAuth" && status === "authenticated") ||
    (mode === "requireGuest" && status === "unauthenticated");

  return (
    <>
      {status === "loading" ? (
        <div className="flex min-h-full items-center justify-center bg-aws-page px-4">
          <div className="border border-aws-sidebar-border bg-aws-content px-6 py-5 text-sm text-aws-text-secondary">
            <p>Checking session…</p>
            <p className="mt-2 text-xs">
              If this does not finish, confirm the API is running on the
              configured base URL.
            </p>
          </div>
        </div>
      ) : null}

      {!allowChildren && status !== "loading" ? (
        <div className="flex min-h-full items-center justify-center bg-aws-page px-4">
          <div className="border border-aws-sidebar-border bg-aws-content px-6 py-5 text-sm text-aws-text-secondary">
            {mode === "requireAuth"
              ? "Redirecting to sign in…"
              : "Redirecting to dashboard…"}
          </div>
        </div>
      ) : null}

      <div
        className={allowChildren ? "contents" : "hidden"}
        aria-hidden={!allowChildren}
      >
        {children}
      </div>
    </>
  );
}
