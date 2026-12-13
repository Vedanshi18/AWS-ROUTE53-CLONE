"use client";

import Link from "next/link";
import type { HostedZone, SortBy, SortOrder } from "@/lib/api";

type HostedZonesTableProps = {
  zones: HostedZone[];
  loading: boolean;
  error: string | null;
  selectedIds: number[];
  sortBy: SortBy;
  sortOrder: SortOrder;
  recordCounts: Record<number, number | undefined>;
  onToggleSort: (column: SortBy) => void;
  onToggleSelect: (zoneId: number) => void;
  onToggleSelectAll: () => void;
  onCreate: () => void;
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

function zoneTypeLabel(zoneType: string) {
  return zoneType === "private" ? "Private hosted zone" : "Public hosted zone";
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
      className="inline-flex items-center gap-1 font-semibold text-aws-text-secondary hover:text-aws-text"
    >
      {label}
      <span className="text-[10px] text-aws-text-secondary" aria-hidden="true">
        {active ? (order === "asc" ? "▲" : "▼") : "◇"}
      </span>
    </button>
  );
}

export default function HostedZonesTable({
  zones,
  loading,
  error,
  selectedIds,
  sortBy,
  sortOrder,
  recordCounts,
  onToggleSort,
  onToggleSelect,
  onToggleSelectAll,
  onCreate,
}: HostedZonesTableProps) {
  const allSelected =
    zones.length > 0 && zones.every((zone) => selectedIds.includes(zone.id));
  const someSelected = selectedIds.length > 0 && !allSelected;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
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
                disabled={loading || zones.length === 0}
                aria-label="Select all hosted zones on this page only"
              />
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5">
              <SortButton
                label="Name"
                active={sortBy === "name"}
                order={sortOrder}
                onClick={() => onToggleSort("name")}
              />
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Type
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Record count
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Description
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5 font-semibold">
              Hosted zone ID
            </th>
            <th className="border-b border-aws-sidebar-border px-2 py-1.5">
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
                colSpan={7}
                className="px-4 py-10 text-center text-aws-text-secondary"
              >
                Loading hosted zones…
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-aws-danger-text">
                {error}
              </td>
            </tr>
          ) : zones.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-12 text-center">
                <p className="text-base font-semibold text-aws-text">
                  No hosted zones
                </p>
                <p className="mx-auto mt-2 max-w-md text-sm text-aws-text-secondary">
                  You don&apos;t have any hosted zones. Create a hosted zone to
                  start routing traffic for your domain.
                </p>
                <button
                  type="button"
                  onClick={onCreate}
                  className="aws-btn-primary mt-4"
                >
                  Create hosted zone
                </button>
              </td>
            </tr>
          ) : (
            zones.map((zone) => {
              const selected = selectedIds.includes(zone.id);
              const count = recordCounts[zone.id];
              return (
                <tr
                  key={zone.id}
                  className={`border-b border-aws-sidebar-border ${
                    selected ? "bg-aws-info-bg/40" : "hover:bg-aws-page/80"
                  }`}
                >
                  <td className="px-2 py-1.5 align-middle">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggleSelect(zone.id)}
                      aria-label={`Select ${zone.name}`}
                    />
                  </td>
                  <td className="px-2 py-1.5 align-middle font-medium">
                    <Link
                      href={`/hosted-zones/${zone.id}`}
                      className="text-aws-link hover:text-aws-link-hover hover:underline"
                    >
                      {zone.name}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text">
                    {zoneTypeLabel(String(zone.zone_type))}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-aws-text-secondary">
                    {typeof count === "number" ? count : "—"}
                  </td>
                  <td className="max-w-[14rem] truncate px-2 py-1.5 align-middle text-aws-text-secondary">
                    {zone.description?.trim() ? zone.description : "—"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle font-mono text-xs text-aws-text-secondary">
                    {zone.id}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 align-middle text-aws-text-secondary">
                    {formatCreatedAt(zone.created_at)}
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
