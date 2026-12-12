"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import DeleteRecordDialog from "@/components/dns-records/DeleteRecordDialog";
import DnsRecordFilters, {
  type DnsRecordFilterValues,
} from "@/components/dns-records/DnsRecordFilters";
import DnsRecordFormModal, {
  type DnsRecordFormValues,
} from "@/components/dns-records/DnsRecordFormModal";
import DnsRecordsTable from "@/components/dns-records/DnsRecordsTable";
import ExportRecordsMenu from "@/components/dns-records/ExportRecordsMenu";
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
} from "@/lib/api";

const PAGE_LIMIT = 10;

const DEFAULT_FILTERS: DnsRecordFilterValues = {
  search: "",
  recordType: "",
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

export default function DnsRecordsPageClient() {
  const params = useParams();
  const zoneId = parseZoneId(params?.zoneId);

  const [zone, setZone] = useState<HostedZone | null>(null);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [zoneLoading, setZoneLoading] = useState(true);

  const [filters, setFilters] = useState<DnsRecordFilterValues>(DEFAULT_FILTERS);
  const [skip, setSkip] = useState(0);
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingRecord, setEditingRecord] = useState<DnsRecord | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState<DnsRecord | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadZone = useCallback(async (id: number) => {
    setZoneLoading(true);
    setZoneError(null);
    try {
      const response = await getHostedZone(id);
      setZone(response);
    } catch (error) {
      setZone(null);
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
            setRecords(retry.items);
            setTotal(retry.total);
            setSkip(adjustedSkip);
            return;
          }
        }

        setRecords(response.items);
        setTotal(response.total);
        setSkip(response.skip);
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
    if (zoneId === null) {
      return;
    }
    const handle = window.setTimeout(() => {
      void loadZone(zoneId);
    }, 0);
    return () => window.clearTimeout(handle);
  }, [zoneId, loadZone]);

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

  function openEditModal(record: DnsRecord) {
    setFormMode("edit");
    setEditingRecord(record);
    setFormError(null);
    setFormOpen(true);
  }

  function openDeleteDialog(record: DnsRecord) {
    setDeletingRecord(record);
    setDeleteError(null);
    setDeleteOpen(true);
  }

  useCreateShortcut(
    !invalidZoneId && zone && !formOpen && !deleteOpen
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
      setDeletingRecord(null);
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
    if (!zoneId || !deletingRecord || deleteSubmitting) {
      return;
    }
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      await deleteDnsRecord(zoneId, deletingRecord.id);
      setToast({ type: "success", text: "DNS record deleted successfully." });
      setDeleteOpen(false);
      setDeletingRecord(null);
      await loadRecords(zoneId, skip, filters);
    } catch (error) {
      setDeleteError(
        error instanceof ApiError
          ? error.detail
          : "Unable to delete DNS record."
      );
    } finally {
      setDeleteSubmitting(false);
    }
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
        <nav className="text-sm text-aws-text-secondary">
          <Link href="/hosted-zones" className="text-aws-link hover:underline">
            Hosted Zones
          </Link>
          <span className="mx-2">›</span>
          <span className="text-aws-text">Records</span>
        </nav>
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
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <nav className="text-sm text-aws-text-secondary">
        <Link href="/hosted-zones" className="text-aws-link hover:underline">
          Hosted Zones
        </Link>
        <span className="mx-2">›</span>
        <span className="text-aws-text">{zone.name}</span>
        <span className="mx-2">›</span>
        <span className="text-aws-text">Records</span>
      </nav>

      <header className="border-b border-aws-sidebar-border pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-aws-text-secondary">
          Route 53
        </p>
        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-aws-text">
              DNS records
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-aws-text-secondary">
              Manage DNS records for{" "}
              <span className="font-medium text-aws-text">{zone.name}</span>
              {zone.zone_type ? ` (${zone.zone_type})` : ""}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/hosted-zones"
              className="inline-flex items-center justify-center border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm font-medium text-aws-text hover:border-aws-orange"
            >
              Back to Hosted Zones
            </Link>
            <ExportRecordsMenu
              zone={zone}
              disabled={formSubmitting || deleteSubmitting}
              onSuccess={(text) => setToast({ type: "success", text })}
              onError={(text) => setToast({ type: "error", text })}
            />
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center bg-aws-orange px-3 py-2 text-sm font-semibold text-aws-squid-ink hover:bg-aws-orange-dark"
            >
              Create record
            </button>
          </div>
        </div>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <DnsRecordFilters
          values={filters}
          onChange={setFilters}
          disabled={formSubmitting || deleteSubmitting}
        />
        <DnsRecordsTable
          records={records}
          loading={loading}
          error={listError}
          onEdit={openEditModal}
          onDelete={openDeleteDialog}
        />
        <PaginationBar
          total={total}
          skip={skip}
          limit={PAGE_LIMIT}
          disabled={loading}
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
        submitting={formSubmitting}
        zoneName={zone?.name ?? ""}
        error={formError}
        onClose={() => {
          if (!formSubmitting) {
            setFormOpen(false);
          }
        }}
        onSubmit={handleFormSubmit}
      />

      <DeleteRecordDialog
        open={deleteOpen}
        record={deletingRecord}
        submitting={deleteSubmitting}
        error={deleteError}
        onCancel={() => {
          if (!deleteSubmitting) {
            setDeleteOpen(false);
            setDeletingRecord(null);
          }
        }}
        onConfirm={handleDeleteConfirm}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
