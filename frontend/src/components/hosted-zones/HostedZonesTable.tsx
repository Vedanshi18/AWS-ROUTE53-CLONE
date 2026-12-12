"use client";

import Link from "next/link";
import type { HostedZone } from "@/lib/api";

type HostedZonesTableProps = {
  zones: HostedZone[];
  loading: boolean;
  error: string | null;
  onEdit: (zone: HostedZone) => void;
  onDelete: (zone: HostedZone) => void;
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

export default function HostedZonesTable({
  zones,
  loading,
  error,
  onEdit,
  onDelete,
}: HostedZonesTableProps) {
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
              Status
            </th>
            <th className="border-b border-aws-sidebar-border px-4 py-3 font-semibold">
              Description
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
                Loading hosted zones…
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-aws-danger-text">
                {error}
              </td>
            </tr>
          ) : zones.length === 0 ? (
            <tr>
              <td
                colSpan={6}
                className="px-4 py-10 text-center text-aws-text-secondary"
              >
                No hosted zones match your filters. Create one to get started.
              </td>
            </tr>
          ) : (
            zones.map((zone) => (
              <tr key={zone.id} className="hover:bg-aws-page/80">
                <td className="border-b border-aws-sidebar-border px-4 py-3 font-medium text-aws-text">
                  {zone.name}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3 capitalize text-aws-text">
                  {zone.zone_type}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3">
                  <span
                    className={`inline-flex border px-2 py-0.5 text-xs font-medium ${
                      zone.is_active
                        ? "border-aws-success-border text-aws-success-text"
                        : "border-aws-sidebar-border text-aws-text-secondary"
                    }`}
                  >
                    {zone.is_active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3 text-aws-text-secondary">
                  {zone.description?.trim() ? zone.description : "—"}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3 text-aws-text-secondary">
                  {formatCreatedAt(zone.created_at)}
                </td>
                <td className="border-b border-aws-sidebar-border px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/hosted-zones/${zone.id}/records`}
                      className="border border-aws-sidebar-border bg-aws-content px-2.5 py-1 text-xs font-medium text-aws-link hover:border-aws-orange"
                    >
                      View Records
                    </Link>
                    <button
                      type="button"
                      onClick={() => onEdit(zone)}
                      className="border border-aws-sidebar-border bg-aws-content px-2.5 py-1 text-xs font-medium text-aws-link hover:border-aws-orange"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(zone)}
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
