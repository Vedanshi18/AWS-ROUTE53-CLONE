"use client";

import type { DnsRecord, SortBy, SortOrder } from "@/lib/api";

type DnsRecordsTableProps = {
  records: DnsRecord[];
  loading: boolean;
  error: string | null;
  selectedIds: number[];
  sortBy: SortBy;
  sortOrder: SortOrder;
  onToggleSort: (column: SortBy) => void;
  onToggleSelect: (recordId: number) => void;
  onToggleSelectAll: () => void;
  onCreate: () => void;
  /** Opens the Edit record pane (AWS: select the record row). */
  onOpenRecord: (record: DnsRecord) => void;
};

function formatCreatedAt(value: string | null) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

function SortButton({
  label,
  active,
  order,
  onClick,
}: {
  label: string;
  active: boolean;
  order: SortOrder;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-aws-text-secondary hover:text-aws-text"
    >
      {label}
      <span className="text-[10px]" aria-hidden="true">
        {active ? (order === "asc" ? "▲" : "▼") : "◇"}
      </span>
    </button>
  );
}

export default function DnsRecordsTable({
  records,
  loading,
  error,
  selectedIds,
  sortBy,
  sortOrder,
  onToggleSort,
  onToggleSelect,
  onToggleSelectAll,
  onCreate,
  onOpenRecord,
}: DnsRecordsTableProps) {
  const allSelected =
    records.length > 0 &&
    records.every((record) => selectedIds.includes(record.id));
  const someSelected = selectedIds.length > 0 && !allSelected;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
        <thead className="bg-aws-sidebar text-aws-text-secondary">
          <tr>
            <th className="w-10 border-b border-aws-sidebar-border px-2 py-1.5">
              <input
                type="checkbox"
                checked={allSelected}
                ref={(el) => {
                  if (el) {
                    el.indeterminate = someSelected;
                  }
                }}
                onChange={onToggleSelectAll}
                disabled={loading || records.length === 0}
                aria-label="Select all DNS records on this page only"
              />
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5">
              <SortButton
                label="Record name"
                active={sortBy === "name"}
                order={sortOrder}
                onClick={() => onToggleSort("name")}
              />
            </th>
            <th className="w-16 border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Type
            </th>
            <th className="w-28 whitespace-nowrap border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Routing policy
            </th>
            <th className="w-24 border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Differentiator
            </th>
            <th className="w-14 border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Alias
            </th>
            <th className="min-w-[12rem] border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Value/Route traffic to
            </th>
            <th className="w-16 border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              TTL
            </th>
            <th className="w-40 border-b border-aws-sidebar-border px-2 py-1.5">
              <SortButton
                label="Created"
                active={sortBy === "created_at"}
                order={sortOrder}
                onClick={() => onToggleSort("created_at")}
              />
            </th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td
                colSpan={9}
                className="px-3 py-8 text-center text-aws-text-secondary"
              >
                Loading DNS records…
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td
                colSpan={9}
                className="px-3 py-8 text-center text-aws-danger-text"
              >
                {error}
              </td>
            </tr>
          ) : records.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-3 py-10 text-center">
                <p className="text-sm font-semibold text-aws-text">
                  No DNS records
                </p>
                <p className="mx-auto mt-1 max-w-md text-sm text-aws-text-secondary">
                  Create records to define how traffic is routed for this hosted
                  zone.
                </p>
                <button
                  type="button"
                  onClick={onCreate}
                  className="aws-btn-primary mt-3"
                >
                  Create record
                </button>
              </td>
            </tr>
          ) : (
            records.map((record) => {
              const selected = selectedIds.includes(record.id);
              return (
                <tr
                  key={record.id}
                  className={`border-b border-aws-sidebar-border ${
                    selected ? "bg-aws-info-bg/40" : "hover:bg-aws-page/80"
                  }`}
                >
                  <td
                    className="px-2 py-1.5 align-middle"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggleSelect(record.id)}
                      aria-label={`Select ${record.name}`}
                    />
                  </td>
                  <td className="max-w-[14rem] truncate px-2 py-1.5 align-middle font-medium text-aws-text">
                    <button
                      type="button"
                      className="max-w-full truncate text-left text-aws-link hover:underline"
                      onClick={() => onOpenRecord(record)}
                      title={record.name}
                    >
                      {record.name}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text">
                    {record.record_type}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text-secondary">
                    Simple
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text-secondary">
                    —
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text-secondary">
                    No
                  </td>
                  <td
                    className="max-w-[20rem] truncate px-2 py-1.5 align-middle font-mono text-xs text-aws-text-secondary"
                    title={record.value}
                  >
                    {record.value}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text-secondary">
                    {record.ttl}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text-secondary">
                    {formatCreatedAt(record.created_at)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
