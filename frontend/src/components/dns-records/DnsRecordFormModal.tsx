"use client";

import { FormEvent, useState } from "react";
import {
  DNS_RECORD_TYPES,
  type DnsRecord,
  type DnsRecordType,
} from "@/lib/api";
import { validateDnsRecordForm } from "@/lib/dns-validation";

export type DnsRecordFormValues = {
  name: string;
  record_type: DnsRecordType;
  value: string;
  ttl: number;
};

type DnsRecordFormModalProps = {
  open: boolean;
  mode: "create" | "edit";
  zoneName: string;
  initialRecord?: DnsRecord | null;
  /** Loaded zone records used for CNAME exclusivity feedback (backend still authoritative). */
  existingRecords?: DnsRecord[];
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: DnsRecordFormValues) => Promise<void> | void;
};

const VALUE_HELPERS: Record<
  DnsRecordType,
  { placeholder: string; helper: string }
> = {
  A: {
    placeholder: "192.0.2.1",
    helper: "IPv4 address for the host.",
  },
  AAAA: {
    placeholder: "2001:db8::1",
    helper: "IPv6 address for the host.",
  },
  CNAME: {
    placeholder: "target.example.com",
    helper: "Canonical hostname this name should alias to.",
  },
  TXT: {
    placeholder: '"v=spf1 ..."',
    helper: "Text value such as SPF, DKIM, or verification strings.",
  },
  MX: {
    placeholder: "10 mail.example.com",
    helper: "Priority followed by the mail server hostname.",
  },
  NS: {
    placeholder: "ns1.example.com",
    helper: "Authoritative name server hostname.",
  },
  PTR: {
    placeholder: "host.example.com",
    helper: "Hostname for reverse DNS lookups.",
  },
  SRV: {
    placeholder: "10 5 5060 sip.example.com",
    helper: "Priority, weight, port, and target hostname.",
  },
  CAA: {
    placeholder: "0 issue example.com",
    helper: "Flags, tag, and CA domain that may issue certificates.",
  },
};

function isDnsRecordType(value: string): value is DnsRecordType {
  return (DNS_RECORD_TYPES as readonly string[]).includes(value);
}

function buildInitialValues(
  mode: "create" | "edit",
  initialRecord?: DnsRecord | null
): DnsRecordFormValues {
  if (mode === "edit" && initialRecord) {
    return {
      name: initialRecord.name,
      record_type: isDnsRecordType(initialRecord.record_type)
        ? initialRecord.record_type
        : "A",
      value: initialRecord.value,
      ttl: initialRecord.ttl,
    };
  }

  return {
    name: "",
    record_type: "A",
    value: "",
    ttl: 300,
  };
}

/**
 * AWS-style Create/Edit record pane (right-side panel).
 * Matches current Route 53 docs: select a record → Edit record pane.
 */
export default function DnsRecordFormModal({
  open,
  mode,
  zoneName,
  initialRecord,
  existingRecords = [],
  submitting,
  error,
  onClose,
  onSubmit,
}: DnsRecordFormModalProps) {
  // Parent remounts via `key` when open/mode/record changes, so initial state
  // is always correct without a setState-in-effect reset.
  const [values, setValues] = useState(() =>
    buildInitialValues(mode, initialRecord)
  );
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    value?: string;
    ttl?: string;
  }>({});

  if (!open) {
    return null;
  }

  const helpers = VALUE_HELPERS[values.record_type];
  const zoneApex = zoneName.replace(/\.$/, "");
  const title = mode === "create" ? "Create record" : "Edit record";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = values.name.trim();
    const trimmedValue = values.value.trim();
    const nextErrors = validateDnsRecordForm({
      name: trimmedName,
      recordType: values.record_type,
      value: trimmedValue,
      ttl: values.ttl,
      zoneName,
      existingRecords,
      excludeRecordId: mode === "edit" ? initialRecord?.id : null,
    });

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    await onSubmit({
      name: trimmedName,
      record_type: values.record_type,
      value: trimmedValue,
      ttl: values.ttl,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Dismiss record pane"
        onClick={() => {
          if (!submitting) {
            onClose();
          }
        }}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="dns-record-form-title"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-aws-sidebar-border bg-aws-content shadow-xl sm:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-aws-sidebar-border px-4 py-3">
          <div>
            <h2
              id="dns-record-form-title"
              className="text-base font-bold text-aws-text"
            >
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-aws-text-secondary">
              Hosted zone: {zoneApex || zoneName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="aws-btn-link !min-h-0 !px-1"
          >
            Close
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <div>
              <label
                htmlFor="record-name"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Record name
              </label>
              <input
                id="record-name"
                value={values.name}
                disabled={submitting}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
                className="aws-input"
                placeholder="www"
              />
              {fieldErrors.name ? (
                <p className="mt-1 text-xs text-aws-danger-text">
                  {fieldErrors.name}
                </p>
              ) : (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  Relative labels (www, api.v1, _sip._tcp), &quot;@&quot; / *, or
                  a name under {zoneApex || "this hosted zone"}.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="record-type"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Record type
              </label>
              <select
                id="record-type"
                value={values.record_type}
                disabled={submitting}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    record_type: event.target.value as DnsRecordType,
                  }))
                }
                className="aws-input"
              >
                {DNS_RECORD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-aws-text-secondary">
                Routing policy is Simple for this clone (no alias targets).
              </p>
            </div>

            <div>
              <label
                htmlFor="record-ttl"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                TTL (seconds)
              </label>
              <input
                id="record-ttl"
                type="number"
                min={0}
                step={1}
                value={values.ttl}
                disabled={submitting}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    ttl: event.target.valueAsNumber,
                  }))
                }
                className="aws-input"
              />
              {fieldErrors.ttl ? (
                <p className="mt-1 text-xs text-aws-danger-text">
                  {fieldErrors.ttl}
                </p>
              ) : (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  Default is 300. Must be 0 or greater.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="record-value"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Value / Route traffic to
              </label>
              <textarea
                id="record-value"
                value={values.value}
                disabled={submitting}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    value: event.target.value,
                  }))
                }
                rows={5}
                className="aws-input font-mono"
                placeholder={helpers.placeholder}
              />
              {fieldErrors.value ? (
                <p className="mt-1 text-xs text-aws-danger-text">
                  {fieldErrors.value}
                </p>
              ) : (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  {helpers.helper} Example: {helpers.placeholder}
                </p>
              )}
            </div>

            {error ? (
              <div className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-sm text-aws-danger-text">
                {error}
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-aws-sidebar-border px-4 py-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="aws-btn-normal"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="aws-btn-primary"
            >
              {submitting
                ? mode === "create"
                  ? "Creating…"
                  : "Saving…"
                : mode === "create"
                  ? "Create records"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
