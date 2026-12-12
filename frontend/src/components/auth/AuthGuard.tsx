"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";

type AuthGuardProps = {
  children: React.ReactNode;
  mode: "requireAuth" | "requireGuest";
};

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

  if (status === "loading") {
    return (
      <div className="flex min-h-full items-center justify-center bg-aws-page px-4">
        <div className="border border-aws-sidebar-border bg-aws-content px-6 py-5 text-sm text-aws-text-secondary">
          Checking session…
        </div>
      </div>
    );
  }

  if (mode === "requireAuth" && status !== "authenticated") {
    return (
      <div className="flex min-h-full items-center justify-center bg-aws-page px-4">
        <div className="border border-aws-sidebar-border bg-aws-content px-6 py-5 text-sm text-aws-text-secondary">
          Redirecting to sign in…
        </div>
      </div>
    );
  }

  if (mode === "requireGuest" && status !== "unauthenticated") {
    return (
      <div className="flex min-h-full items-center justify-center bg-aws-page px-4">
        <div className="border border-aws-sidebar-border bg-aws-content px-6 py-5 text-sm text-aws-text-secondary">
          Redirecting to dashboard…
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
