export default function HostedZonesPage() {
  return (
    <div className="space-y-6">
      <header className="border-b border-aws-sidebar-border pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-aws-text-secondary">
          Route 53
        </p>
        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-aws-text">Hosted zones</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-aws-text-secondary">
              A hosted zone is a container for records that define how to route
              traffic for a domain. Full create, search, edit, and delete flows
              will connect to the backend in a later phase.
            </p>
          </div>
          <button
            type="button"
            disabled
            className="inline-flex cursor-not-allowed items-center justify-center border border-aws-sidebar-border bg-aws-orange/70 px-3 py-2 text-sm font-medium text-aws-squid-ink opacity-70"
            title="Available in a later phase"
          >
            Create hosted zone
          </button>
        </div>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <div className="flex flex-col gap-3 border-b border-aws-sidebar-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-aws-text">Hosted zones</h2>
          <div className="flex flex-1 flex-col gap-2 sm:max-w-md sm:flex-row sm:justify-end">
            <input
              type="search"
              disabled
              placeholder="Search hosted zones (coming soon)"
              className="w-full border border-aws-sidebar-border bg-aws-page px-3 py-2 text-sm text-aws-text-secondary"
              aria-label="Search hosted zones"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-left text-sm">
            <thead className="bg-aws-sidebar text-aws-text-secondary">
              <tr>
                <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
                  Hosted zone name
                </th>
                <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
                  Type
                </th>
                <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
                  Record count
                </th>
                <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
                  Description
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-10 text-center text-aws-text-secondary"
                >
                  No hosted zones to display yet. CRUD and API wiring arrive in
                  Phase 6.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-aws-sidebar-border px-4 py-3 text-xs text-aws-text-secondary">
          <span>Pagination controls will appear here</span>
          <span>0 zones</span>
        </div>
      </section>
    </div>
  );
}
