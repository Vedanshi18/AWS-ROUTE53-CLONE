"use client";

import type { SortBy, SortOrder, ZoneType } from "@/lib/api";

export type HostedZoneFilterValues = {
  search: string;
  zoneType: "" | ZoneType;
  isActive: "" | "true" | "false";
  sortBy: SortBy;
  sortOrder: SortOrder;
};

type HostedZoneFiltersProps = {
  values: HostedZoneFilterValues;
  onChange: (next: HostedZoneFilterValues) => void;
  disabled?: boolean;
};

export default function HostedZoneFilters({
  values,
  onChange,
  disabled = false,
}: HostedZoneFiltersProps) {
  return (
    <div className="flex flex-col gap-2 border-b border-aws-sidebar-border px-4 py-3 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between">
      <h2 className="text-sm font-semibold text-aws-text">Hosted zones</h2>
      <div className="grid w-full gap-2 sm:grid-cols-2 lg:flex lg:w-auto lg:flex-wrap lg:justify-end">
        <input
          type="search"
          value={values.search}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...values, search: event.target.value })
          }
          placeholder="Search by name"
          data-shortcut-search
          className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60 lg:w-52"
          aria-label="Search hosted zones"
        />
        <select
          value={values.zoneType}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...values,
              zoneType: event.target.value as HostedZoneFilterValues["zoneType"],
            })
          }
          className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text disabled:opacity-60"
          aria-label="Filter by zone type"
        >
          <option value="">All types</option>
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
        <select
          value={values.isActive}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...values,
              isActive: event.target.value as HostedZoneFilterValues["isActive"],
            })
          }
          className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text disabled:opacity-60"
          aria-label="Filter by active status"
        >
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
        <select
          value={`${values.sortBy}:${values.sortOrder}`}
          disabled={disabled}
          onChange={(event) => {
            const [sortBy, sortOrder] = event.target.value.split(":") as [
              SortBy,
              SortOrder,
            ];
            onChange({ ...values, sortBy, sortOrder });
          }}
          className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text disabled:opacity-60"
          aria-label="Sort hosted zones"
        >
          <option value="name:asc">Name (A-Z)</option>
          <option value="name:desc">Name (Z-A)</option>
          <option value="created_at:desc">Newest first</option>
          <option value="created_at:asc">Oldest first</option>
        </select>
      </div>
    </div>
  );
}
