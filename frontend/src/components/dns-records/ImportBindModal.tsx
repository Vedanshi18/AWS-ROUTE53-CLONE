"use client";

import { useState } from "react";
import {
  ApiError,
  importBindZoneFile,
  type BindImportConflict,
  type BindImportIssue,
  type DnsRecord,
  type HostedZone,
} from "@/lib/api";
import {
  findImportConflictsWithExisting,
  parseBindZoneFile,
  type ParsedBindRecord,
} from "@/lib/bind-import";

type ImportBindModalProps = {
  open: boolean;
  zone: HostedZone;
  /** Current zone records for client-side CNAME / exact-duplicate preview. */
  existingRecords?: DnsRecord[];
  onClose: () => void;
  onImported: (count: number) => void;
  onError: (message: string) => void;
  /** Kept for compatibility; atomic import never leaves a partial write. */
  onPartialImport?: (created: number) => void;
};

/**
 * AWS Import zone file pane: paste zone-file contents, then submit once to
 * the atomic backend import endpoint.
 * Docs: https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-creating-import.html
 */
export default function ImportBindModal({
  open,
  zone,
  existingRecords = [],
  onClose,
  onImported,
  onError,
}: ImportBindModalProps) {
  const [zoneText, setZoneText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedBindRecord[]>([]);
  const [issues, setIssues] = useState<BindImportIssue[]>([]);
  const [conflicts, setConflicts] = useState<BindImportConflict[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  function applyParsedText(text: string, sourceLabel: string | null) {
    setParseError(null);
    setParsed([]);
    setIssues([]);
    setConflicts([]);
    setFileName(sourceLabel);
    setZoneText(text);

    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }

    // Client-side preview only; the backend re-parses authoritatively on submit.
    const result = parseBindZoneFile(text, zone.name);
    const existingConflicts = findImportConflictsWithExisting(
      result.records,
      existingRecords,
      zone.name
    );
    const allConflicts = [...result.conflicts, ...existingConflicts];
    setParsed(result.records);
    setIssues(result.issues);
    setConflicts(allConflicts);

    if (allConflicts.length > 0) {
      setParseError(
        `Import blocked: ${allConflicts.length} conflict${
          allConflicts.length === 1 ? "" : "s"
        } in the zone file. No records will be created until conflicts are fixed.`
      );
      return;
    }

    if (result.records.length === 0) {
      setParseError(
        result.issues[0]?.message ??
          "No valid records to import from this zone file."
      );
    }
  }

  async function handleFileChange(file: File | null) {
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      applyParsedText(text, file.name);
    } catch {
      setParseError(
        "Unable to read that file. Choose a plain-text BIND zone file."
      );
      setParsed([]);
      setIssues([]);
      setConflicts([]);
      setFileName(null);
    }
  }

  async function handleImport() {
    if (!zoneText.trim() || submitting || conflicts.length > 0) {
      return;
    }
    setSubmitting(true);
    try {
      const result = await importBindZoneFile(zone.id, zoneText);
      setIssues(result.issues ?? []);
      setConflicts(result.conflicts ?? []);

      if (!result.success) {
        setParseError(result.message);
        if ((result.conflicts?.length ?? 0) > 0) {
          onError(result.message);
        }
        return;
      }

      onImported(result.imported);
      onClose();
    } catch (error) {
      const detail =
        error instanceof ApiError
          ? error.detail
          : error instanceof Error
            ? error.message
            : "Unknown error";
      onError(`Import failed (${detail}). No records were created.`);
    } finally {
      setSubmitting(false);
    }
  }

  const zoneApex = zone.name.replace(/\.$/, "");
  const canImport =
    !submitting &&
    zoneText.trim().length > 0 &&
    conflicts.length === 0 &&
    parsed.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Dismiss import pane"
        onClick={() => {
          if (!submitting) {
            onClose();
          }
        }}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-bind-title"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-aws-sidebar-border bg-aws-content shadow-xl sm:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-aws-sidebar-border px-4 py-3">
          <div>
            <h2
              id="import-bind-title"
              className="text-base font-bold text-aws-text"
            >
              Import zone file
            </h2>
            <p className="mt-0.5 text-xs text-aws-text-secondary">
              Hosted zone: {zoneApex}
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

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
            <p className="text-aws-text-secondary">
              Paste BIND zone-file contents. Import runs as a single atomic
              server transaction: if any record already exists (exact name,
              type, value, and TTL), nothing is created. Same name/type with
              different values is allowed.
            </p>

            <div>
              <label
                htmlFor="bind-paste"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Zone file
              </label>
              <textarea
                id="bind-paste"
                value={zoneText}
                disabled={submitting}
                rows={12}
                spellCheck={false}
                className="aws-input font-mono text-xs"
                placeholder={`; Paste BIND zone file here\n$ORIGIN ${zoneApex}.\nwww 300 IN A 192.0.2.1`}
                onChange={(event) => {
                  applyParsedText(event.target.value, null);
                }}
              />
            </div>

            <div>
              <label
                htmlFor="bind-file"
                className="mb-1 block text-sm font-bold text-aws-text"
              >
                Or upload a file
              </label>
              <p className="mb-1 text-xs text-aws-text-secondary">
                Convenience for this clone — AWS expects paste into the Import
                zone file pane.
              </p>
              <input
                id="bind-file"
                type="file"
                accept=".zone,.txt,.bind,text/plain"
                disabled={submitting}
                onChange={(event) =>
                  void handleFileChange(event.target.files?.[0] ?? null)
                }
                className="block w-full text-sm text-aws-text"
              />
              {fileName ? (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  Loaded from {fileName}
                </p>
              ) : null}
            </div>

            {parseError ? (
              <p className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-aws-danger-text">
                {parseError}
              </p>
            ) : null}

            {conflicts.length > 0 ? (
              <div className="max-h-48 overflow-y-auto border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-xs text-aws-danger-text">
                <p className="font-bold">Conflicts (import blocked)</p>
                <ul className="mt-1 list-disc pl-4">
                  {conflicts.slice(0, 40).map((conflict) => (
                    <li key={`${conflict.line}-${conflict.reason}`}>
                      {conflict.line > 0 ? `Line ${conflict.line}: ` : ""}
                      {conflict.name ? `${conflict.name} ` : ""}
                      {conflict.record_type ? `${conflict.record_type} — ` : ""}
                      {conflict.reason}
                    </li>
                  ))}
                </ul>
                {conflicts.length > 40 ? (
                  <p className="mt-1">…and {conflicts.length - 40} more</p>
                ) : null}
              </div>
            ) : null}

            {parsed.length > 0 && conflicts.length === 0 ? (
              <p className="text-aws-text">
                Ready to import{" "}
                <span className="font-semibold">{parsed.length}</span> record
                {parsed.length === 1 ? "" : "s"}
                {issues.length > 0
                  ? ` (${issues.length} non-blocking line${
                      issues.length === 1 ? "" : "s"
                    } skipped)`
                  : ""}
                .
              </p>
            ) : null}

            {issues.length > 0 ? (
              <div className="max-h-40 overflow-y-auto border border-aws-warning-border bg-aws-warning-bg px-3 py-2 text-xs text-aws-warning-text">
                <p className="font-bold">Skipped / issues</p>
                <ul className="mt-1 list-disc pl-4">
                  {issues.slice(0, 40).map((issue) => (
                    <li key={`${issue.line}-${issue.message}`}>
                      {issue.line > 0 ? `Line ${issue.line}: ` : ""}
                      {issue.message}
                    </li>
                  ))}
                </ul>
                {issues.length > 40 ? (
                  <p className="mt-1">…and {issues.length - 40} more</p>
                ) : null}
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
              type="button"
              disabled={!canImport}
              onClick={() => void handleImport()}
              className="aws-btn-primary"
            >
              {submitting
                ? "Importing…"
                : parsed.length > 0 && conflicts.length === 0
                  ? `Import ${parsed.length} records`
                  : "Import"}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
