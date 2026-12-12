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

export default function DnsRecordFormModal({
  open,
  mode,
  zoneName,
  initialRecord,
  submitting,
  error,
  onClose,
  onSubmit,
}: DnsRecordFormModalProps) {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dns-record-form-title"
        className="w-full max-w-lg border border-aws-sidebar-border bg-aws-content shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-aws-sidebar-border px-4 py-3">
          <h2
            id="dns-record-form-title"
            className="text-base font-semibold text-aws-text"
          >
            {mode === "create" ? "Create DNS record" : "Edit DNS record"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-sm text-aws-text-secondary hover:text-aws-text disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-4 py-4" noValidate>
          <div>
            <label
              htmlFor="record-name"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Record name
            </label>
            <input
              id="record-name"
              value={values.name}
              disabled={submitting}
              onChange={(event) =>
                setValues((current) => ({ ...current, name: event.target.value }))
              }
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60"
              placeholder="www.example.com"
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-xs text-aws-danger-text">{fieldErrors.name}</p>
            ) : (
              <p className="mt-1 text-xs text-aws-text-secondary">
                Relative labels (www, api.v1, _sip._tcp), &quot;@&quot; / *, or a
                name under {zoneApex || "this hosted zone"}.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="record-type"
              className="mb-1 block text-sm font-medium text-aws-text"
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
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text disabled:opacity-60"
            >
              {DNS_RECORD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="record-ttl"
              className="mb-1 block text-sm font-medium text-aws-text"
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
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60"
            />
            {fieldErrors.ttl ? (
              <p className="mt-1 text-xs text-aws-danger-text">{fieldErrors.ttl}</p>
            ) : (
              <p className="mt-1 text-xs text-aws-text-secondary">
                Default is 300. Must be 0 or greater.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="record-value"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Value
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
              rows={4}
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 font-mono text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60"
              placeholder={helpers.placeholder}
            />
            {fieldErrors.value ? (
              <p className="mt-1 text-xs text-aws-danger-text">{fieldErrors.value}</p>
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

          <div className="flex justify-end gap-2 border-t border-aws-sidebar-border pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm font-medium text-aws-text disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="bg-aws-orange px-3 py-2 text-sm font-semibold text-aws-squid-ink hover:bg-aws-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? mode === "create"
                  ? "Creating…"
                  : "Saving…"
                : mode === "create"
                  ? "Create DNS record"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
