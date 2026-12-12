import { Suspense } from "react";
import AuthGuard from "@/components/auth/AuthGuard";
import ConsoleShell from "@/components/console/ConsoleShell";

export default function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full items-center justify-center bg-aws-page px-4">
          <div className="border border-aws-sidebar-border bg-aws-content px-6 py-5 text-sm text-aws-text-secondary">
            Loading console…
          </div>
        </div>
      }
    >
      <AuthGuard mode="requireAuth">
        <ConsoleShell>{children}</ConsoleShell>
      </AuthGuard>
    </Suspense>
  );
}
