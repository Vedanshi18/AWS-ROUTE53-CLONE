import ComingSoon from "@/components/console/ComingSoon";

export default function HealthChecksPage() {
  return (
    <div className="space-y-6">
      <header className="border-b border-aws-sidebar-border pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-aws-text-secondary">
          Route 53
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-aws-text">
          Health checks
        </h1>
      </header>
      <ComingSoon title="Health checks" />
    </div>
  );
}
