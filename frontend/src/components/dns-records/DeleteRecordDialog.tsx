"use client";

import type { DnsRecord } from "@/lib/api";

type DeleteRecordDialogProps = {
  open: boolean;
  record: DnsRecord | null;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
};

export default function DeleteRecordDialog({
  open,
  record,
  submitting,
  error,
  onCancel,
  onConfirm,
}: DeleteRecordDialogProps) {
  if (!open || !record) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-record-title"
        aria-describedby="delete-record-description"
        className="w-full max-w-md border border-aws-sidebar-border bg-aws-content shadow-lg"
      >
        <div className="border-b border-aws-sidebar-border px-4 py-3">
          <h2
            id="delete-record-title"
            className="text-base font-semibold text-aws-text"
          >
            Delete DNS record
          </h2>
        </div>
        <div className="space-y-3 px-4 py-4 text-sm leading-6 text-aws-text-secondary">
          <p id="delete-record-description">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-aws-text">{record.name}</span>{" "}
            ({record.record_type})?
          </p>
          <p className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-aws-danger-text">
            This action cannot be undone. Traffic that depends on this record
            may stop resolving correctly.
          </p>
          {error ? (
            <p className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-aws-danger-text">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-aws-sidebar-border px-4 py-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm font-medium text-aws-text disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={submitting}
            className="border border-red-700 bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Deleting…" : "Delete DNS record"}
          </button>
        </div>
      </div>
    </div>
  );
}
