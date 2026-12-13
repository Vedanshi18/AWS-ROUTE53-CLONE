"use client";

import {
  DNS_RECORD_TYPES,
  type DnsRecordType,
  type SortBy,
  type SortOrder,
} from "@/lib/api";

export type DnsRecordFilterValues = {
  search: string;
  recordType: "" | DnsRecordType;
  /** UI parity with AWS; clone only supports Simple. */
  routingPolicy: "" | "Simple";
  /** UI parity with AWS; clone has no alias records. */
  alias: "" | "yes" | "no";
  sortBy: SortBy;
  sortOrder: SortOrder;
};

type DnsRecordFiltersProps = {
  values: DnsRecordFilterValues;
  onChange: (next: DnsRecordFilterValues) => void;
  disabled?: boolean;
  matchCount?: number;
};

export default function DnsRecordFilters({
  values,
  onChange,
  disabled = false,
  matchCount,
}: DnsRecordFiltersProps) {
  const filtering =
    Boolean(values.search.trim()) ||
    Boolean(values.recordType) ||
    Boolean(values.routingPolicy) ||
    Boolean(values.alias);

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
          placeholder="Filter records by property or value"
          data-shortcut-search
          className="aws-input"
          aria-label="Search DNS records"
        />
      </div>
      <select
        value={values.recordType}
        disabled={disabled}
        onChange={(event) =>
          onChange({
            ...values,
            recordType: event.target.value as DnsRecordFilterValues["recordType"],
          })
        }
        className="aws-input !w-[7.5rem] shrink-0"
        aria-label="Filter by record type"
      >
        <option value="">Type</option>
        {DNS_RECORD_TYPES.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
      <select
        value={values.routingPolicy}
        disabled={disabled}
        onChange={(event) =>
          onChange({
            ...values,
            routingPolicy: event.target
              .value as DnsRecordFilterValues["routingPolicy"],
          })
        }
        className="aws-input !w-[9.5rem] shrink-0"
        aria-label="Filter by routing policy"
        title="This clone only supports Simple routing"
      >
        <option value="">Routing policy</option>
        <option value="Simple">Simple</option>
      </select>
      <select
        value={values.alias}
        disabled={disabled}
        onChange={(event) =>
          onChange({
            ...values,
            alias: event.target.value as DnsRecordFilterValues["alias"],
          })
        }
        className="aws-input !w-[7rem] shrink-0"
        aria-label="Filter by alias"
        title="This clone does not create alias records"
      >
        <option value="">Alias</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
      {filtering && typeof matchCount === "number" ? (
        <span className="shrink-0 text-xs text-aws-text-secondary">
          {matchCount} match{matchCount === 1 ? "" : "es"}
        </span>
      ) : null}
    </div>
  );
}
