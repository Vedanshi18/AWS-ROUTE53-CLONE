"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import DeleteZoneDialog from "@/components/hosted-zones/DeleteZoneDialog";
import HostedZoneFilters, {
  type HostedZoneFilterValues,
} from "@/components/hosted-zones/HostedZoneFilters";
import HostedZoneFormModal, {
  type HostedZoneFormValues,
} from "@/components/hosted-zones/HostedZoneFormModal";
import HostedZonesTable from "@/components/hosted-zones/HostedZonesTable";
import PaginationBar from "@/components/hosted-zones/PaginationBar";
import {
  useCreateShortcut,
  useEscapeShortcut,
} from "@/components/shortcuts/ShortcutsProvider";
import Toast, { type ToastMessage } from "@/components/ui/Toast";
import {
  ApiError,
  createHostedZone,
  deleteHostedZone,
  listDnsRecords,
  listHostedZones,
  updateHostedZone,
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

const DEFAULT_FILTERS: HostedZoneFilterValues = {
  search: "",
  zoneType: "",
  isActive: "",
  sortBy: "name",
  sortOrder: "asc",
};

export default function HostedZonesPage() {
  const router = useRouter();
  const [filters, setFilters] = useState<HostedZoneFilterValues>(DEFAULT_FILTERS);
  const [skip, setSkip] = useState(0);
  const [zones, setZones] = useState<HostedZone[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectionCache, setSelectionCache] = useState<
    Record<number, HostedZone>
  >({});
  const [recordCounts, setRecordCounts] = useState<
    Record<number, number | undefined>
  >({});

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingZone, setEditingZone] = useState<HostedZone | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingZones, setDeletingZones] = useState<HostedZone[]>([]);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const selectedZones = useMemo(
    () => resolveSelectedItems(selectedIds, selectionCache),
    [selectedIds, selectionCache]
  );

  const loadZones = useCallback(
    async (nextSkip: number, nextFilters: HostedZoneFilterValues) => {
      setLoading(true);
      setListError(null);
      try {
        const response = await listHostedZones({
          search: nextFilters.search.trim() || undefined,
          zone_type: nextFilters.zoneType || undefined,
          is_active:
            nextFilters.isActive === ""
              ? undefined
              : nextFilters.isActive === "true",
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
            const retry = await listHostedZones({
              search: nextFilters.search.trim() || undefined,
              zone_type: nextFilters.zoneType || undefined,
              is_active:
                nextFilters.isActive === ""
                  ? undefined
                  : nextFilters.isActive === "true",
              skip: adjustedSkip,
              limit: PAGE_LIMIT,
              sort_by: nextFilters.sortBy,
              sort_order: nextFilters.sortOrder,
            });
            items = retry.items;
            nextTotal = retry.total;
          }
        }

        setZones(items);
        setTotal(nextTotal);
        setSkip(adjustedSkip);
        setSelectionCache((current) => mergeSelectionCache(current, items));

        const counts = await Promise.all(
          items.map(async (zone) => {
            try {
              const page = await listDnsRecords(zone.id, { skip: 0, limit: 1 });
              return [zone.id, page.total] as const;
            } catch {
              return [zone.id, undefined] as const;
            }
          })
        );
        setRecordCounts(Object.fromEntries(counts));
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.detail
            : "Failed to load hosted zones.";
        setZones([]);
        setTotal(0);
        setRecordCounts({});
        setListError(message);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSkip(0);
      void loadZones(0, filters);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [filters, loadZones]);

  function handleFiltersChange(next: HostedZoneFilterValues) {
    setSelectedIds([]);
    setSelectionCache({});
    setFilters(next);
  }

  const openCreateModal = useCallback(() => {
    setFormMode("create");
    setEditingZone(null);
    setFormError(null);
    setFormOpen(true);
  }, []);

  function openEditSelected() {
    if (selectedZones.length !== 1) {
      return;
    }
    setFormMode("edit");
    setEditingZone(selectedZones[0]);
    setFormError(null);
    setFormOpen(true);
  }

  function openDeleteSelected() {
    if (selectedZones.length === 0) {
      return;
    }
    setDeletingZones(selectedZones);
    setDeleteError(null);
    setDeleteOpen(true);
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

  useCreateShortcut(!formOpen && !deleteOpen ? openCreateModal : null);
  useEscapeShortcut(formOpen, () => {
    if (!formSubmitting) {
      setFormOpen(false);
    }
  });
  useEscapeShortcut(deleteOpen, () => {
    if (!deleteSubmitting) {
      setDeleteOpen(false);
      setDeletingZones([]);
    }
  });

  async function handleFormSubmit(values: HostedZoneFormValues) {
    if (formSubmitting) {
      return;
    }
    setFormSubmitting(true);
    setFormError(null);
    try {
      if (formMode === "create") {
        const created = await createHostedZone({
          name: values.name,
          description: values.description || null,
          zone_type: values.zone_type,
        });
        setToast({ type: "success", text: "Hosted zone created successfully." });
        setFormOpen(false);
        router.push(`/hosted-zones/${created.id}`);
        return;
      }
      if (editingZone) {
        await updateHostedZone(editingZone.id, {
          name: values.name,
          description: values.description || null,
          zone_type: values.zone_type,
          is_active: values.is_active,
        });
        setToast({ type: "success", text: "Hosted zone updated successfully." });
      }
      setFormOpen(false);
      await loadZones(skip, filters);
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? error.detail
          : "Unable to save hosted zone."
      );
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (deletingZones.length === 0 || deleteSubmitting) {
      return;
    }
    setDeleteSubmitting(true);
    setDeleteError(null);
    const targets = [...deletingZones];
    let deleted = 0;
    const failures: string[] = [];

    for (const zone of targets) {
      try {
        await deleteHostedZone(zone.id);
        deleted += 1;
      } catch (error) {
        const detail =
          error instanceof ApiError
            ? error.detail
            : "Unable to delete hosted zone.";
        failures.push(`${zone.name}: ${detail}`);
      }
    }

    await loadZones(skip, filters);
    setSelectedIds([]);
    setSelectionCache({});

    if (failures.length === 0) {
      setToast({
        type: "success",
        text:
          deleted === 1
            ? "Hosted zone deleted successfully."
            : `${deleted} hosted zones deleted successfully.`,
      });
      setDeleteOpen(false);
      setDeletingZones([]);
    } else if (deleted === 0) {
      setDeleteError(
        `No hosted zones were deleted. ${failures[0]}${
          failures.length > 1 ? ` (+${failures.length - 1} more)` : ""
        }`
      );
    } else {
      setToast({
        type: "error",
        text: `Deleted ${deleted} of ${targets.length} hosted zones. ${failures.length} failed.`,
      });
      setDeleteError(failures.join(" · "));
      setDeletingZones(
        targets.filter((zone) =>
          failures.some((failure) => failure.startsWith(`${zone.name}:`))
        )
      );
    }

    setDeleteSubmitting(false);
  }

  const busy = formSubmitting || deleteSubmitting;

  return (
    <div className="space-y-4">
      <header className="border-b border-aws-sidebar-border pb-3">
        <h1 className="text-xl font-bold text-aws-text">Hosted zones</h1>
        <p className="mt-1 max-w-3xl text-sm text-aws-text-secondary">
          Create and manage containers for DNS records that define how to route
          traffic for your domains.
        </p>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <div className="flex flex-col gap-2 border-b border-aws-sidebar-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-aws-text">Hosted zones</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="aws-btn-normal"
              disabled={busy || selectedZones.length !== 1}
              onClick={() => {
                if (selectedZones[0]) {
                  router.push(`/hosted-zones/${selectedZones[0].id}`);
                }
              }}
            >
              View details
            </button>
            <button
              type="button"
              className="aws-btn-normal"
              disabled={busy || selectedZones.length !== 1}
              onClick={openEditSelected}
            >
              Edit
            </button>
            <button
              type="button"
              className="aws-btn-normal"
              disabled={busy || selectedZones.length === 0}
              onClick={openDeleteSelected}
            >
              {selectedZones.length > 1
                ? `Delete (${selectedZones.length})`
                : "Delete"}
            </button>
            <button
              type="button"
              className="aws-btn-primary"
              disabled={busy}
              onClick={openCreateModal}
            >
              Create hosted zone
            </button>
          </div>
        </div>

        <HostedZoneFilters
          values={filters}
          onChange={handleFiltersChange}
          disabled={busy}
          matchCount={total}
        />
        <HostedZonesTable
          zones={zones}
          loading={loading}
          error={listError}
          selectedIds={selectedIds}
          sortBy={filters.sortBy}
          sortOrder={filters.sortOrder}
          recordCounts={recordCounts}
          onToggleSort={handleToggleSort}
          onToggleSelect={(zoneId) => {
            const zone = zones.find((item) => item.id === zoneId);
            setSelectedIds((current) => toggleIdInSelection(current, zoneId));
            if (zone) {
              setSelectionCache((current) =>
                mergeSelectionCache(current, [zone])
              );
            }
          }}
          onToggleSelectAll={() => {
            const pageIds = zones.map((zone) => zone.id);
            const selectAllOnPage = !zones.every((zone) =>
              selectedIds.includes(zone.id)
            );
            setSelectedIds((current) =>
              selectPageIds(current, pageIds, selectAllOnPage)
            );
            if (selectAllOnPage) {
              setSelectionCache((current) =>
                mergeSelectionCache(current, zones)
              );
            }
          }}
          onCreate={openCreateModal}
        />
        <PaginationBar
          total={total}
          skip={skip}
          limit={PAGE_LIMIT}
          disabled={loading || busy}
          onPageChange={(nextSkip) => {
            setSkip(nextSkip);
            void loadZones(nextSkip, filters);
          }}
        />
      </section>

      <HostedZoneFormModal
        key={
          formOpen
            ? `${formMode}-${editingZone?.id ?? "new"}`
            : "hosted-zone-form-closed"
        }
        open={formOpen}
        mode={formMode}
        initialZone={editingZone}
        submitting={formSubmitting}
        error={formError}
        onClose={() => {
          if (!formSubmitting) {
            setFormOpen(false);
          }
        }}
        onSubmit={handleFormSubmit}
      />

      <DeleteZoneDialog
        key={
          deleteOpen
            ? `delete-${deletingZones.map((z) => z.id).join("-")}`
            : "delete-closed"
        }
        open={deleteOpen}
        zones={deletingZones}
        submitting={deleteSubmitting}
        error={deleteError}
        onCancel={() => {
          if (!deleteSubmitting) {
            setDeleteOpen(false);
            setDeletingZones([]);
          }
        }}
        onConfirm={handleDeleteConfirm}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
