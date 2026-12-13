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
  matchCount?: number;
};

export default function HostedZoneFilters({
  values,
  onChange,
  disabled = false,
  matchCount,
}: HostedZoneFiltersProps) {
  const filtering =
    Boolean(values.search.trim()) ||
    Boolean(values.zoneType) ||
    Boolean(values.isActive);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-aws-sidebar-border px-3 py-2">
      <div className="min-w-[12rem] flex-1 basis-[14rem] md:max-w-sm lg:max-w-md">
        <input
          type="search"
          value={values.search}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...values, search: event.target.value })
          }
          placeholder="Find hosted zones by name"
          data-shortcut-search
          className="aws-input"
          aria-label="Search hosted zones"
        />
      </div>
      <select
        value={values.zoneType}
        disabled={disabled}
        onChange={(event) =>
          onChange({
            ...values,
            zoneType: event.target.value as HostedZoneFilterValues["zoneType"],
          })
        }
        className="aws-input !w-[11.5rem] shrink-0"
        aria-label="Filter by zone type"
      >
        <option value="">All types</option>
        <option value="public">Public hosted zone</option>
        <option value="private">Private hosted zone</option>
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
        className="aws-input !w-[9.5rem] shrink-0"
        aria-label="Filter by status"
      >
        <option value="">All statuses</option>
        <option value="true">Active</option>
        <option value="false">Inactive</option>
      </select>
      {filtering && typeof matchCount === "number" ? (
        <span className="shrink-0 text-xs text-aws-text-secondary">
          {matchCount} match{matchCount === 1 ? "" : "es"}
        </span>
      ) : null}
    </div>
  );
}
