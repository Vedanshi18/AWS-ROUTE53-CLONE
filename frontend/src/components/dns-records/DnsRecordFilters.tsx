"use client";

import { DNS_RECORD_TYPES, type DnsRecordType, type SortBy, type SortOrder } from "@/lib/api";

export type DnsRecordFilterValues = {
  search: string;
  recordType: "" | DnsRecordType;
  sortBy: SortBy;
  sortOrder: SortOrder;
};

type DnsRecordFiltersProps = {
  values: DnsRecordFilterValues;
  onChange: (next: DnsRecordFilterValues) => void;
  disabled?: boolean;
};

export default function DnsRecordFilters({
  values,
  onChange,
  disabled = false,
}: DnsRecordFiltersProps) {
  return (
    <div className="flex flex-col gap-2 border-b border-aws-sidebar-border px-4 py-3 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between">
      <h2 className="text-sm font-semibold text-aws-text">DNS records</h2>
      <div className="grid w-full gap-2 sm:grid-cols-2 lg:flex lg:w-auto lg:flex-wrap lg:justify-end">
        <input
          type="search"
          value={values.search}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...values, search: event.target.value })
          }
          placeholder="Search by record name"
          data-shortcut-search
          className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60 lg:w-56"
          aria-label="Search DNS records"
        />
        <select
          value={values.recordType}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...values,
              recordType: event.target
                .value as DnsRecordFilterValues["recordType"],
            })
          }
          className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text disabled:opacity-60"
          aria-label="Filter by record type"
        >
          <option value="">All record types</option>
          {DNS_RECORD_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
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
          aria-label="Sort DNS records"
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
