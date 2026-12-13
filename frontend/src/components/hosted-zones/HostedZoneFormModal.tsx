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

/**
 * AWS Route 53 uses a right-hand Create/Edit Hosted Zone pane.
 * Keep the same field set; only the chrome matches console layout.
 */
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

  const title = mode === "create" ? "Create hosted zone" : "Edit hosted zone";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = values.name.trim();
    if (!trimmedName) {
      setFieldErrors({ name: "Domain name is required." });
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Dismiss hosted zone pane"
        onClick={() => {
          if (!submitting) {
            onClose();
          }
        }}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="hosted-zone-form-title"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-aws-sidebar-border bg-aws-content shadow-xl sm:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-aws-sidebar-border px-4 py-3">
          <h2
            id="hosted-zone-form-title"
            className="text-base font-bold text-aws-text"
          >
            {title}
          </h2>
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
                htmlFor="zone-name"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Domain name
              </label>
              <input
                id="zone-name"
                value={values.name}
                disabled={submitting || mode === "edit"}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
                className="aws-input"
                placeholder="example.com"
              />
              {fieldErrors.name ? (
                <p className="mt-1 text-xs text-aws-danger-text">
                  {fieldErrors.name}
                </p>
              ) : (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  {mode === "edit"
                    ? "Domain name cannot be changed after the hosted zone is created."
                    : "Enter the domain name you want to route traffic for."}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="zone-description"
                className="mb-1 block text-sm font-bold text-aws-text"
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
                className="aws-input"
                placeholder="Optional description"
              />
            </div>

            <div>
              <label
                htmlFor="zone-type"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Type
              </label>
              <select
                id="zone-type"
                value={values.zone_type}
                disabled={submitting || mode === "edit"}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    zone_type: event.target.value as ZoneType,
                  }))
                }
                className="aws-input"
              >
                <option value="public">Public hosted zone</option>
                <option value="private">Private hosted zone</option>
              </select>
              {mode === "edit" ? (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  Type cannot be changed after the hosted zone is created.
                </p>
              ) : null}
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
                  ? "Create hosted zone"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
