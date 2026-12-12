"use client";

import type { DnsRecord } from "@/lib/api";

type DnsRecordsTableProps = {
  records: DnsRecord[];
  loading: boolean;
  error: string | null;
  onEdit: (record: DnsRecord) => void;
  onDelete: (record: DnsRecord) => void;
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

export default function DnsRecordsTable({
  records,
  loading,
  error,
  onEdit,
  onDelete,
}: DnsRecordsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="bg-aws-sidebar text-aws-text-secondary">
          <tr>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              Name
            </th>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              Type
            </th>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              Value
            </th>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              TTL
            </th>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              Created
            </th>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td
                colSpan={6}
                className="px-4 py-10 text-center text-aws-text-secondary"
              >
                Loading DNS records…
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-aws-danger-text">
                {error}
              </td>
            </tr>
          ) : records.length === 0 ? (
            <tr>
              <td
                colSpan={6}
                className="px-4 py-10 text-center text-aws-text-secondary"
              >
                No DNS records match your filters. Create one to get started.
              </td>
            </tr>
          ) : (
            records.map((record) => (
              <tr key={record.id} className="hover:bg-aws-page/80">
                <td className="border-b border-aws-sidebar-border px-4 py-3 font-medium text-aws-text">
                  {record.name}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3 text-aws-text">
                  {record.record_type}
                </td>
                <td className="max-w-xs border-b border-aws-sidebar-border px-4 py-3 break-words text-aws-text-secondary">
                  {record.value}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3 text-aws-text-secondary">
                  {record.ttl}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3 text-aws-text-secondary">
                  {formatCreatedAt(record.created_at)}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(record)}
                      className="border border-aws-sidebar-border bg-aws-content px-2.5 py-1 text-xs font-medium text-aws-link hover:border-aws-orange"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(record)}
                      className="border border-aws-danger-border bg-aws-content px-2.5 py-1 text-xs font-medium text-aws-danger-text hover:bg-aws-danger-bg"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
