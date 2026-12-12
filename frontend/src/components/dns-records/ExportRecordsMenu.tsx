"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ApiError, type DnsRecord, type HostedZone } from "@/lib/api";
import {
  buildBindZoneExport,
  buildJsonExport,
  downloadTextFile,
  fetchAllDnsRecordsForZone,
  sanitizeZoneFilename,
} from "@/lib/dns-export";

type ExportRecordsMenuProps = {
  zone: HostedZone;
  disabled?: boolean;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
};

type ExportFormat = "json" | "bind";

export default function ExportRecordsMenu({
  zone,
  disabled = false,
  onSuccess,
  onError,
}: ExportRecordsMenuProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleExport(format: ExportFormat) {
    if (exporting || disabled) {
      return;
    }

    setExporting(true);
    setOpen(false);

    try {
      const records: DnsRecord[] = await fetchAllDnsRecordsForZone(zone.id);
      const baseName = sanitizeZoneFilename(zone.name);

      if (format === "json") {
        downloadTextFile(
          `${baseName}-dns-records.json`,
          buildJsonExport(zone, records),
          "application/json;charset=utf-8"
        );
        onSuccess?.(
          records.length === 0
            ? "Exported empty JSON file for this hosted zone."
            : `Exported ${records.length} DNS record${records.length === 1 ? "" : "s"} as JSON.`
        );
        return;
      }

      downloadTextFile(
        `${baseName}.zone`,
        buildBindZoneExport(zone, records),
        "text/plain;charset=utf-8"
      );
      onSuccess?.(
        records.length === 0
          ? "Exported empty BIND zone file for this hosted zone."
          : `Exported ${records.length} DNS record${records.length === 1 ? "" : "s"} as BIND.`
      );
    } catch (error) {
      onError?.(
        error instanceof ApiError
          ? error.detail
          : "Unable to export DNS records."
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        disabled={disabled || exporting}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex items-center justify-center border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm font-medium text-aws-text hover:border-aws-orange disabled:cursor-not-allowed disabled:opacity-60"
      >
        {exporting ? "Exporting…" : "Export"}
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Export DNS records"
          className="absolute right-0 z-20 mt-1 w-52 border border-aws-sidebar-border bg-aws-content shadow-md"
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-sm text-aws-text hover:bg-aws-sidebar"
            onClick={() => void handleExport("json")}
          >
            Export as JSON
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full border-t border-aws-sidebar-border px-3 py-2 text-left text-sm text-aws-text hover:bg-aws-sidebar"
            onClick={() => void handleExport("bind")}
          >
            Export as BIND zone file
          </button>
        </div>
      ) : null}
    </div>
  );
}
