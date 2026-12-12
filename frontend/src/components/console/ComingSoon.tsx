type ComingSoonProps = {
  title: string;
  description?: string;
};

export default function ComingSoon({
  title,
  description = "This section is mocked for the Route 53 clone assignment and will be available later.",
}: ComingSoonProps) {
  return (
    <div className="flex min-h-[320px] flex-col items-start justify-center border border-dashed border-aws-sidebar-border bg-aws-content px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-aws-text-secondary">
        Placeholder
      </p>
      <h2 className="mt-2 text-xl font-semibold text-aws-text">{title}</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-aws-text-secondary">
        {description}
      </p>
      <p className="mt-6 text-sm font-medium text-aws-orange-dark">Coming soon</p>
    </div>
  );
}
