"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useBreadcrumbSetLabelOptional } from "@/components/console/BreadcrumbOverrideContext";
import DeleteRecordDialog from "@/components/dns-records/DeleteRecordDialog";
import DnsRecordFilters, {
  type DnsRecordFilterValues,
} from "@/components/dns-records/DnsRecordFilters";
import DnsRecordFormModal, {
  type DnsRecordFormValues,
} from "@/components/dns-records/DnsRecordFormModal";
import DnsRecordsTable from "@/components/dns-records/DnsRecordsTable";
import ExportRecordsMenu from "@/components/dns-records/ExportRecordsMenu";
import ImportBindModal from "@/components/dns-records/ImportBindModal";
import PaginationBar from "@/components/hosted-zones/PaginationBar";
import {
  useCreateShortcut,
  useEscapeShortcut,
} from "@/components/shortcuts/ShortcutsProvider";
import Toast, { type ToastMessage } from "@/components/ui/Toast";
import {
  ApiError,
  createDnsRecord,
  deleteDnsRecord,
  getHostedZone,
  listDnsRecords,
  updateDnsRecord,
  type DnsRecord,
  type HostedZone,
  type SortBy,
} from "@/lib/api";
import {
  mergeSelectionCache,
  resolveSelectedItems,
  selectPageIds,
  toggleIdInSelection,
} from "@/lib/selection";

const PAGE_LIMIT = 10;

const DEFAULT_FILTERS: DnsRecordFilterValues = {
  search: "",
  recordType: "",
  routingPolicy: "",
  alias: "",
  sortBy: "name",
  sortOrder: "asc",
};

function parseZoneId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

type DnsRecordsPageClientProps = {
  /** When true, omit outer page chrome (used inside zone details tabs). */
  embedded?: boolean;
  zoneIdOverride?: number;
  zoneOverride?: HostedZone | null;
  /** Notified after create/update/delete/import so parent details can refresh counts. */
  onRecordsChanged?: () => void;
};

export default function DnsRecordsPageClient({
  embedded = false,
  zoneIdOverride,
  zoneOverride = null,
  onRecordsChanged,
}: DnsRecordsPageClientProps) {
  const params = useParams();
  const zoneIdFromRoute = parseZoneId(params?.zoneId);
  const zoneId = zoneIdOverride ?? zoneIdFromRoute;

  const [fetchedZone, setFetchedZone] = useState<HostedZone | null>(null);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [zoneLoading, setZoneLoading] = useState(!zoneOverride);
  const zone = zoneOverride ?? fetchedZone;

  const [filters, setFilters] = useState<DnsRecordFilterValues>(DEFAULT_FILTERS);
  const [skip, setSkip] = useState(0);
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectionCache, setSelectionCache] = useState<
    Record<number, DnsRecord>
  >({});
  const [selectingAllMatching, setSelectingAllMatching] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingRecord, setEditingRecord] = useState<DnsRecord | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingRecords, setDeletingRecords] = useState<DnsRecord[]>([]);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const setBreadcrumbLabel = useBreadcrumbSetLabelOptional();

  // Alias=Yes never matches (no alias records). Alias=No / All show API page.
  const visibleRecords = useMemo(() => {
    if (filters.alias === "yes") {
      return [];
    }
    return records;
  }, [filters.alias, records]);

  const visibleTotal =
    filters.alias === "yes" ? 0 : total;

  // Resolve from cache so off-page selections survive pagination (bulk delete bugfix).
  const selectedRecords = useMemo(
    () => resolveSelectedItems(selectedIds, selectionCache),
    [selectedIds, selectionCache]
  );

  const pageSelectedCount = visibleRecords.filter((record) =>
    selectedIds.includes(record.id)
  ).length;

  const loadZone = useCallback(async (id: number) => {
    setZoneLoading(true);
    setZoneError(null);
    try {
      const response = await getHostedZone(id);
      setFetchedZone(response);
    } catch (error) {
      setFetchedZone(null);
      setZoneError(
        error instanceof ApiError
          ? error.detail
          : "Unable to load this hosted zone."
      );
    } finally {
      setZoneLoading(false);
    }
  }, []);

  const loadRecords = useCallback(
    async (id: number, nextSkip: number, nextFilters: DnsRecordFilterValues) => {
      setLoading(true);
      setListError(null);
      try {
        const response = await listDnsRecords(id, {
          search: nextFilters.search.trim() || undefined,
          record_type: nextFilters.recordType || undefined,
          skip: nextSkip,
          limit: PAGE_LIMIT,
          sort_by: nextFilters.sortBy,
          sort_order: nextFilters.sortOrder,
        });

        let adjustedSkip = nextSkip;
        let items = response.items;
        let nextTotal = response.total;

        if (response.total > 0 && response.items.length === 0 && nextSkip > 0) {
          adjustedSkip = Math.max(
            0,
            (Math.ceil(response.total / PAGE_LIMIT) - 1) * PAGE_LIMIT
          );
          if (adjustedSkip !== nextSkip) {
            const retry = await listDnsRecords(id, {
              search: nextFilters.search.trim() || undefined,
              record_type: nextFilters.recordType || undefined,
              skip: adjustedSkip,
              limit: PAGE_LIMIT,
              sort_by: nextFilters.sortBy,
              sort_order: nextFilters.sortOrder,
            });
            items = retry.items;
            nextTotal = retry.total;
          }
        }

        setRecords(items);
        setTotal(nextTotal);
        setSkip(adjustedSkip);
        // Keep cross-page selection; only refresh cache with rows we can see.
        setSelectionCache((current) => mergeSelectionCache(current, items));
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.detail
            : "Failed to load DNS records.";
        setRecords([]);
        setTotal(0);
        setListError(message);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (zoneOverride || zoneId === null) {
      return;
    }
    const handle = window.setTimeout(() => {
      void loadZone(zoneId);
    }, 0);
    return () => window.clearTimeout(handle);
  }, [zoneId, zoneOverride, loadZone]);

  useEffect(() => {
    if (embedded || !setBreadcrumbLabel || zoneId === null || !zone?.name) {
      return;
    }
    const key = `hosted-zone:${zoneId}`;
    setBreadcrumbLabel(key, zone.name);
    return () => {
      setBreadcrumbLabel(key, null);
    };
  }, [embedded, setBreadcrumbLabel, zoneId, zone?.name]);

  useEffect(() => {
    if (zoneId === null || !zone) {
      return;
    }
    const handle = window.setTimeout(() => {
      setSkip(0);
      void loadRecords(zoneId, 0, filters);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [zoneId, zone, filters, loadRecords]);

  function handleFiltersChange(next: DnsRecordFilterValues) {
    setSelectedIds([]);
    setSelectionCache({});
    setFilters(next);
  }

  const invalidZoneId = zoneId === null;
  const resolvedZoneError = invalidZoneId
    ? "Invalid hosted zone ID."
    : zoneError;
  const showZoneError = invalidZoneId || Boolean(zoneError) || !zone;

  const openCreateModal = useCallback(() => {
    setFormMode("create");
    setEditingRecord(null);
    setFormError(null);
    setFormOpen(true);
  }, []);

  function openEditSelected() {
    if (selectedRecords.length !== 1) {
      return;
    }
    openEditRecord(selectedRecords[0]);
  }

  function openEditRecord(record: DnsRecord) {
    setFormMode("edit");
    setEditingRecord(record);
    setFormError(null);
    setFormOpen(true);
    setSelectedIds([record.id]);
    setSelectionCache((current) => mergeSelectionCache(current, [record]));
  }

  function openDeleteSelected() {
    if (selectedRecords.length === 0) {
      return;
    }
    // Snapshot the full cached selection (may span pages).
    setDeletingRecords([...selectedRecords]);
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function selectAllMatchingRecords() {
    if (
      !zoneId ||
      selectingAllMatching ||
      formSubmitting ||
      deleteSubmitting
    ) {
      return;
    }
    setSelectingAllMatching(true);
    try {
      if (filters.alias === "yes") {
        setSelectedIds([]);
        setSelectionCache({});
        return;
      }
      // Page through the same server-side search/type filters as the table.
      const matched: DnsRecord[] = [];
      let nextSkip = 0;
      const pageSize = 100;
      while (true) {
        const page = await listDnsRecords(zoneId, {
          search: filters.search.trim() || undefined,
          record_type: filters.recordType || undefined,
          skip: nextSkip,
          limit: pageSize,
          sort_by: filters.sortBy,
          sort_order: filters.sortOrder,
        });
        matched.push(...page.items);
        if (matched.length >= page.total || page.items.length === 0) {
          break;
        }
        nextSkip += page.items.length;
      }
      setSelectedIds(matched.map((record) => record.id));
      setSelectionCache((current) => mergeSelectionCache(current, matched));
      setToast({
        type: "success",
        text: `Selected ${matched.length} matching DNS record${
          matched.length === 1 ? "" : "s"
        }.`,
      });
    } catch (error) {
      setToast({
        type: "error",
        text:
          error instanceof ApiError
            ? error.detail
            : "Unable to select all matching records.",
      });
    } finally {
      setSelectingAllMatching(false);
    }
  }

  function handleToggleSort(column: SortBy) {
    setFilters((current) => {
      if (current.sortBy === column) {
        return {
          ...current,
          sortOrder: current.sortOrder === "asc" ? "desc" : "asc",
        };
      }
      return { ...current, sortBy: column, sortOrder: "asc" };
    });
  }

  useCreateShortcut(
    !invalidZoneId && zone && !formOpen && !deleteOpen && !importOpen
      ? openCreateModal
      : null
  );
  useEscapeShortcut(formOpen, () => {
    if (!formSubmitting) {
      setFormOpen(false);
    }
  });
  useEscapeShortcut(deleteOpen, () => {
    if (!deleteSubmitting) {
      setDeleteOpen(false);
      setDeletingRecords([]);
    }
  });
  useEscapeShortcut(importOpen, () => {
    if (!formSubmitting) {
      setImportOpen(false);
    }
  });

  async function handleFormSubmit(values: DnsRecordFormValues) {
    if (!zoneId || formSubmitting) {
      return;
    }
    setFormSubmitting(true);
    setFormError(null);
    try {
      if (formMode === "create") {
        await createDnsRecord(zoneId, {
          name: values.name,
          record_type: values.record_type,
          value: values.value,
          ttl: values.ttl,
        });
        setToast({ type: "success", text: "DNS record created successfully." });
      } else if (editingRecord) {
        await updateDnsRecord(zoneId, editingRecord.id, {
          name: values.name,
          record_type: values.record_type,
          value: values.value,
          ttl: values.ttl,
        });
        setToast({ type: "success", text: "DNS record updated successfully." });
      }
      setFormOpen(false);
      await loadRecords(zoneId, formMode === "create" ? 0 : skip, filters);
      if (formMode === "create") {
        setSkip(0);
      }
      onRecordsChanged?.();
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? error.detail
          : "Unable to save DNS record."
      );
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!zoneId || deletingRecords.length === 0 || deleteSubmitting) {
      return;
    }
    setDeleteSubmitting(true);
    setDeleteError(null);
    const targets = [...deletingRecords];
    let deleted = 0;
    const failures: string[] = [];

    for (const record of targets) {
      try {
        await deleteDnsRecord(zoneId, record.id);
        deleted += 1;
      } catch (error) {
        const detail =
          error instanceof ApiError
            ? error.detail
            : "Unable to delete DNS record.";
        failures.push(`${record.name} (${record.record_type}): ${detail}`);
      }
    }

    await loadRecords(zoneId, skip, filters);
    onRecordsChanged?.();
    setSelectedIds([]);
    setSelectionCache({});

    if (failures.length === 0) {
      setToast({
        type: "success",
        text:
          deleted === 1
            ? "DNS record deleted successfully."
            : `${deleted} DNS records deleted successfully.`,
      });
      setDeleteOpen(false);
      setDeletingRecords([]);
    } else if (deleted === 0) {
      setDeleteError(
        `No DNS records were deleted. ${failures[0]}${
          failures.length > 1 ? ` (+${failures.length - 1} more)` : ""
        }`
      );
    } else {
      setToast({
        type: "error",
        text: `Deleted ${deleted} of ${targets.length} DNS records. ${failures.length} failed.`,
      });
      setDeleteError(failures.join(" · "));
      setDeletingRecords(
        targets.filter((record) =>
          failures.some((failure) =>
            failure.startsWith(`${record.name} (${record.record_type}):`)
          )
        )
      );
    }

    setDeleteSubmitting(false);
  }

  if (!invalidZoneId && zoneLoading) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-aws-text-secondary">Loading hosted zone…</p>
      </div>
    );
  }

  if (showZoneError || !zone || zoneId === null) {
    return (
      <div className="space-y-4">
        {!embedded ? (
          <div className="border border-aws-danger-border bg-aws-danger-bg px-4 py-6 text-sm text-aws-danger-text">
            <p className="font-semibold">Unable to open DNS records</p>
            <p className="mt-2">
              {resolvedZoneError ??
                "This hosted zone could not be found or you do not have access to it."}
            </p>
            <Link
              href="/hosted-zones"
              className="mt-4 inline-flex text-aws-link hover:underline"
            >
              Return to Hosted Zones
            </Link>
          </div>
        ) : (
          <p className="text-sm text-aws-danger-text">
            {resolvedZoneError ?? "Unable to load records for this zone."}
          </p>
        )}
      </div>
    );
  }

  const busy = formSubmitting || deleteSubmitting;

  return (
    <div className={embedded ? "space-y-3" : "space-y-4"}>
      {!embedded ? (
        <header className="border-b border-aws-sidebar-border pb-3">
          <h1 className="text-xl font-bold text-aws-text">Records</h1>
          <p className="mt-1 text-sm text-aws-text-secondary">
            Manage DNS records for{" "}
            <Link
              href={`/hosted-zones/${zone.id}`}
              className="font-medium text-aws-link hover:underline"
            >
              {zone.name}
            </Link>
            .
          </p>
        </header>
      ) : null}

      <section className="border border-aws-sidebar-border bg-aws-content">
        <div className="flex flex-col gap-2 border-b border-aws-sidebar-border px-3 py-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-aws-text">
              Records ({visibleTotal})
            </h2>
            {selectedIds.length > 0 ? (
              <p className="mt-0.5 text-xs text-aws-text-secondary">
                {selectedIds.length} selected
                {selectedIds.length > pageSelectedCount
                  ? ` (${pageSelectedCount} on this page)`
                  : ""}
                {" · "}
                <button
                  type="button"
                  className="font-semibold text-aws-link hover:underline"
                  onClick={() => {
                    setSelectedIds([]);
                    setSelectionCache({});
                  }}
                >
                  Clear
                </button>
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="aws-btn-normal"
              disabled={busy || selectedRecords.length !== 1}
              onClick={openEditSelected}
            >
              Edit
            </button>
            <button
              type="button"
              className="aws-btn-normal"
              disabled={busy || selectedRecords.length === 0}
              onClick={openDeleteSelected}
            >
              {selectedRecords.length > 1
                ? `Delete record (${selectedRecords.length})`
                : "Delete record"}
            </button>
            <button
              type="button"
              className="aws-btn-normal"
              disabled={busy}
              onClick={() => setImportOpen(true)}
            >
              Import zone file
            </button>
            <ExportRecordsMenu
              zone={zone}
              disabled={busy}
              onSuccess={(text) => setToast({ type: "success", text })}
              onError={(text) => setToast({ type: "error", text })}
            />
            <button
              type="button"
              className="aws-btn-primary"
              disabled={busy}
              onClick={openCreateModal}
            >
              Create record
            </button>
          </div>
        </div>

        <DnsRecordFilters
          values={filters}
          onChange={handleFiltersChange}
          disabled={busy}
          matchCount={visibleTotal}
        />
        {visibleTotal > visibleRecords.length &&
        pageSelectedCount === visibleRecords.length &&
        visibleRecords.length > 0 ? (
          <div className="border-b border-aws-sidebar-border bg-aws-info-bg px-3 py-2 text-xs text-aws-info-text">
            All {visibleRecords.length} records on this page are selected.{" "}
            <button
              type="button"
              className="font-semibold text-aws-link hover:underline disabled:opacity-60"
              disabled={selectingAllMatching || busy}
              onClick={() => void selectAllMatchingRecords()}
            >
              {selectingAllMatching
                ? "Selecting…"
                : `Select all ${visibleTotal} matching records`}
            </button>
          </div>
        ) : null}
        <DnsRecordsTable
          records={visibleRecords}
          loading={loading}
          error={
            filters.alias === "yes"
              ? null
              : listError
          }
          selectedIds={selectedIds}
          sortBy={filters.sortBy}
          sortOrder={filters.sortOrder}
          onToggleSort={handleToggleSort}
          onToggleSelect={(recordId) => {
            const record = visibleRecords.find((item) => item.id === recordId);
            setSelectedIds((current) => toggleIdInSelection(current, recordId));
            if (record) {
              setSelectionCache((current) =>
                mergeSelectionCache(current, [record])
              );
            }
          }}
          onToggleSelectAll={() => {
            const pageIds = visibleRecords.map((record) => record.id);
            const selectAllOnPage = !visibleRecords.every((record) =>
              selectedIds.includes(record.id)
            );
            setSelectedIds((current) =>
              selectPageIds(current, pageIds, selectAllOnPage)
            );
            if (selectAllOnPage) {
              setSelectionCache((current) =>
                mergeSelectionCache(current, visibleRecords)
              );
            }
          }}
          onCreate={openCreateModal}
          onOpenRecord={openEditRecord}
        />
        <PaginationBar
          total={visibleTotal}
          skip={skip}
          limit={PAGE_LIMIT}
          disabled={loading || busy}
          itemLabel="records"
          onPageChange={(nextSkip) => {
            setSkip(nextSkip);
            void loadRecords(zoneId, nextSkip, filters);
          }}
        />
      </section>

      <DnsRecordFormModal
        key={
          formOpen
            ? `${formMode}-${editingRecord?.id ?? "new"}`
            : "dns-record-form-closed"
        }
        open={formOpen}
        mode={formMode}
        initialRecord={editingRecord}
        existingRecords={[
          ...records,
          ...Object.values(selectionCache).filter(
            (cached) => !records.some((row) => row.id === cached.id)
          ),
        ]}
        submitting={formSubmitting}
        zoneName={zone.name}
        error={formError}
        onClose={() => {
          if (!formSubmitting) {
            setFormOpen(false);
          }
        }}
        onSubmit={handleFormSubmit}
      />

      <DeleteRecordDialog
        key={
          deleteOpen
            ? `delete-${deletingRecords.map((r) => r.id).join("-")}`
            : "delete-closed"
        }
        open={deleteOpen}
        records={deletingRecords}
        submitting={deleteSubmitting}
        error={deleteError}
        onCancel={() => {
          if (!deleteSubmitting) {
            setDeleteOpen(false);
            setDeletingRecords([]);
          }
        }}
        onConfirm={handleDeleteConfirm}
      />

      <ImportBindModal
        key={importOpen ? "import-open" : "import-closed"}
        open={importOpen}
        zone={zone}
        existingRecords={[
          ...records,
          ...Object.values(selectionCache).filter(
            (cached) => !records.some((row) => row.id === cached.id)
          ),
        ]}
        onClose={() => setImportOpen(false)}
        onImported={(count) => {
          setToast({
            type: "success",
            text: `Imported ${count} DNS record${count === 1 ? "" : "s"} from BIND.`,
          });
          void loadRecords(zoneId, 0, filters);
          setSkip(0);
          onRecordsChanged?.();
        }}
        onPartialImport={() => {
          void loadRecords(zoneId, 0, filters);
          setSkip(0);
          onRecordsChanged?.();
        }}
        onError={(message) => setToast({ type: "error", text: message })}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
