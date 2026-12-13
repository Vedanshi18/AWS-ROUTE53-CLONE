"use client";

import { useState } from "react";
import type { HostedZone } from "@/lib/api";

type DeleteZoneDialogProps = {
  open: boolean;
  zones: HostedZone[];
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
};

export default function DeleteZoneDialog({
  open,
  zones,
  submitting,
  error,
  onCancel,
  onConfirm,
}: DeleteZoneDialogProps) {
  const [confirmText, setConfirmText] = useState("");

  if (!open || zones.length === 0) {
    return null;
  }

  const multi = zones.length > 1;
  const expected = "delete";
  const confirmed = confirmText.trim().toLowerCase() === expected;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-zone-title"
        aria-describedby="delete-zone-description"
        className="w-full max-w-md border border-aws-sidebar-border bg-aws-content shadow-lg"
      >
        <div className="border-b border-aws-sidebar-border px-4 py-3">
          <h2
            id="delete-zone-title"
            className="text-base font-bold text-aws-text"
          >
            {multi
              ? `Delete ${zones.length} hosted zones`
              : "Delete hosted zone"}
          </h2>
        </div>
        <div className="space-y-3 px-4 py-4 text-sm leading-6 text-aws-text-secondary">
          <p id="delete-zone-description">
            {multi ? (
              <>
                Permanently delete{" "}
                <span className="font-semibold text-aws-text">
                  {zones.length} hosted zones
                </span>
                ?
              </>
            ) : (
              <>
                Permanently delete{" "}
                <span className="font-semibold text-aws-text">
                  {zones[0].name}
                </span>
                ?
              </>
            )}
          </p>
          {multi ? (
            <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-aws-text">
              {zones.map((zone) => (
                <li key={zone.id}>{zone.name}</li>
              ))}
            </ul>
          ) : null}
          <p className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-aws-danger-text">
            This also deletes all DNS records in{" "}
            {multi ? "these hosted zones" : "this hosted zone"}.
          </p>
          <div>
            <label
              htmlFor="confirm-delete-zones"
              className="mb-1 block text-sm font-bold text-aws-text"
            >
              To confirm, type <span className="font-mono">delete</span>
            </label>
            <input
              id="confirm-delete-zones"
              value={confirmText}
              disabled={submitting}
              onChange={(event) => setConfirmText(event.target.value)}
              className="aws-input"
              autoComplete="off"
            />
          </div>
          {error ? (
            <p className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-aws-danger-text">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-aws-sidebar-border px-4 py-3">
          <button
            type="button"
            onClick={() => {
              setConfirmText("");
              onCancel();
            }}
            disabled={submitting}
            className="aws-btn-normal"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={submitting || !confirmed}
            className="inline-flex min-h-8 items-center justify-center border-2 border-transparent bg-red-700 px-5 text-sm font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Deleting…" : multi ? "Delete zones" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
