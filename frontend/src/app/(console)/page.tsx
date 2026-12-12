import Link from "next/link";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <header className="border-b border-aws-sidebar-border pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-aws-text-secondary">
          Route 53
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-aws-text">Dashboard</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-aws-text-secondary">
          Manage public DNS records for your domains with a Route 53–style
          console experience. Create hosted zones, then add common record types
          such as A, AAAA, CNAME, TXT, and MX.
        </p>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <div className="border-b border-aws-sidebar-border px-4 py-3">
          <h2 className="text-sm font-semibold text-aws-text">Get started</h2>
        </div>
        <div className="space-y-4 px-4 py-4 text-sm leading-6 text-aws-text-secondary">
          <p>
            Use the left navigation to open{" "}
            <span className="font-medium text-aws-text">Hosted zones</span> when
            you are ready to manage DNS. Other console sections are mocked as
            placeholders for this assignment.
          </p>
          <Link
            href="/hosted-zones"
            className="inline-flex items-center border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm font-medium text-aws-link hover:border-aws-orange hover:text-aws-orange-dark"
          >
            Go to Hosted zones
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="border border-aws-sidebar-border bg-aws-content px-4 py-4">
          <h3 className="text-sm font-semibold text-aws-text">Hosted zones</h3>
          <p className="mt-2 text-sm leading-6 text-aws-text-secondary">
            Container for DNS records that define how traffic is routed for a
            domain and its subdomains.
          </p>
        </div>
        <div className="border border-aws-sidebar-border bg-aws-content px-4 py-4">
          <h3 className="text-sm font-semibold text-aws-text">DNS records</h3>
          <p className="mt-2 text-sm leading-6 text-aws-text-secondary">
            Record sets inside a hosted zone map names to values such as IP
            addresses, aliases, and mail exchangers.
          </p>
        </div>
      </section>
    </div>
  );
}
