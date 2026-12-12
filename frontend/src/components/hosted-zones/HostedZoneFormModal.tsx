"use client";

import { FormEvent, useState } from "react";
import type { HostedZone, ZoneType } from "@/lib/api";

export type HostedZoneFormValues = {
  name: string;
  description: string;
  zone_type: ZoneType;
  is_active: boolean;
};

type HostedZoneFormModalProps = {
  open: boolean;
  mode: "create" | "edit";
  initialZone?: HostedZone | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: HostedZoneFormValues) => Promise<void> | void;
};

function buildInitialValues(
  mode: "create" | "edit",
  initialZone?: HostedZone | null
): HostedZoneFormValues {
  if (mode === "edit" && initialZone) {
    return {
      name: initialZone.name,
      description: initialZone.description ?? "",
      zone_type: initialZone.zone_type === "private" ? "private" : "public",
      is_active: initialZone.is_active,
    };
  }

  return {
    name: "",
    description: "",
    zone_type: "public",
    is_active: true,
  };
}

export default function HostedZoneFormModal({
  open,
  mode,
  initialZone,
  submitting,
  error,
  onClose,
  onSubmit,
}: HostedZoneFormModalProps) {
  const [values, setValues] = useState(() =>
    buildInitialValues(mode, initialZone)
  );
  const [fieldErrors, setFieldErrors] = useState<{ name?: string }>({});

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = values.name.trim();
    if (!trimmedName) {
      setFieldErrors({ name: "Hosted zone name is required." });
      return;
    }
    setFieldErrors({});
    await onSubmit({
      ...values,
      name: trimmedName,
      description: values.description.trim(),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hosted-zone-form-title"
        className="w-full max-w-lg border border-aws-sidebar-border bg-aws-content shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-aws-sidebar-border px-4 py-3">
          <h2
            id="hosted-zone-form-title"
            className="text-base font-semibold text-aws-text"
          >
            {mode === "create" ? "Create hosted zone" : "Edit hosted zone"}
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
              htmlFor="zone-name"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Domain name
            </label>
            <input
              id="zone-name"
              value={values.name}
              disabled={submitting}
              onChange={(event) =>
                setValues((current) => ({ ...current, name: event.target.value }))
              }
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60"
              placeholder="example.com"
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-xs text-aws-danger-text">{fieldErrors.name}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="zone-description"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Description
            </label>
            <textarea
              id="zone-description"
              value={values.description}
              disabled={submitting}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              rows={3}
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange disabled:opacity-60"
              placeholder="Optional description"
            />
          </div>

          <div>
            <label
              htmlFor="zone-type"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Type
            </label>
            <select
              id="zone-type"
              value={values.zone_type}
              disabled={submitting}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  zone_type: event.target.value as ZoneType,
                }))
              }
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text disabled:opacity-60"
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          </div>

          {mode === "edit" ? (
            <label className="flex items-center gap-2 text-sm text-aws-text">
              <input
                type="checkbox"
                checked={values.is_active}
                disabled={submitting}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    is_active: event.target.checked,
                  }))
                }
              />
              Active
            </label>
          ) : null}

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
                  ? "Create hosted zone"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
