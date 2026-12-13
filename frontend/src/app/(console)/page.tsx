import Link from "next/link";

export default function DashboardPage() {
  return (
    <div className="space-y-4">
      <header className="border-b border-aws-sidebar-border pb-3">
        <h1 className="text-xl font-bold text-aws-text">Dashboard</h1>
        <p className="mt-1 max-w-3xl text-sm text-aws-text-secondary">
          Route 53–style console for managing hosted zones and DNS records.
          Metrics, health checks, and traffic policies are not implemented in
          this clone.
        </p>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <div className="border-b border-aws-sidebar-border px-3 py-2">
          <h2 className="text-sm font-bold text-aws-text">Get started</h2>
        </div>
        <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-sm text-aws-text-secondary">
            Open Hosted zones to create a zone, then add records (A, AAAA,
            CNAME, TXT, MX, and more). Other sidebar sections are Coming Soon
            placeholders.
          </p>
          <Link href="/hosted-zones" className="aws-btn-primary shrink-0">
            Go to Hosted zones
          </Link>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="border border-aws-sidebar-border bg-aws-content px-3 py-3">
          <h3 className="text-sm font-bold text-aws-text">Hosted zones</h3>
          <p className="mt-1 text-sm text-aws-text-secondary">
            Containers for DNS records that route traffic for a domain and its
            subdomains.
          </p>
          <Link
            href="/hosted-zones"
            className="mt-2 inline-flex text-sm font-bold text-aws-link hover:underline"
          >
            View hosted zones
          </Link>
        </div>
        <div className="border border-aws-sidebar-border bg-aws-content px-3 py-3">
          <h3 className="text-sm font-bold text-aws-text">DNS records</h3>
          <p className="mt-1 text-sm text-aws-text-secondary">
            Record sets inside a hosted zone map names to values such as IP
            addresses and mail exchangers. Open a zone to manage its records.
          </p>
          <Link
            href="/hosted-zones"
            className="mt-2 inline-flex text-sm font-bold text-aws-link hover:underline"
          >
            Choose a hosted zone
          </Link>
        </div>
      </section>

      <p className="text-xs text-aws-text-secondary">
        Coming Soon (not implemented): health checks, traffic policies,
        Resolver, Profiles, DNSSEC signing, and hosted zone tags.
      </p>
    </div>
  );
}
