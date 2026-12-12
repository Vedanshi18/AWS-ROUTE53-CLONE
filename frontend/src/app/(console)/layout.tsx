import AuthGuard from "@/components/auth/AuthGuard";
import ConsoleShell from "@/components/console/ConsoleShell";

export default function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard mode="requireAuth">
      <ConsoleShell>{children}</ConsoleShell>
    </AuthGuard>
  );
}
