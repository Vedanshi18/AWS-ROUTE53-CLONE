"use client";

import { useCallback, useEffect, useState } from "react";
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
  listHostedZones,
  updateHostedZone,
  type HostedZone,
} from "@/lib/api";

const PAGE_LIMIT = 10;

const DEFAULT_FILTERS: HostedZoneFilterValues = {
  search: "",
  zoneType: "",
  isActive: "",
  sortBy: "name",
  sortOrder: "asc",
};

export default function HostedZonesPage() {
  const [filters, setFilters] = useState<HostedZoneFilterValues>(DEFAULT_FILTERS);
  const [skip, setSkip] = useState(0);
  const [zones, setZones] = useState<HostedZone[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingZone, setEditingZone] = useState<HostedZone | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingZone, setDeletingZone] = useState<HostedZone | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadZones = useCallback(async (nextSkip: number, nextFilters: HostedZoneFilterValues) => {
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
          setZones(retry.items);
          setTotal(retry.total);
          setSkip(adjustedSkip);
          return;
        }
      }

      setZones(response.items);
      setTotal(response.total);
      setSkip(response.skip);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.detail
          : "Failed to load hosted zones.";
      setZones([]);
      setTotal(0);
      setListError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSkip(0);
      void loadZones(0, filters);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [filters, loadZones]);

  const openCreateModal = useCallback(() => {
    setFormMode("create");
    setEditingZone(null);
    setFormError(null);
    setFormOpen(true);
  }, []);

  function openEditModal(zone: HostedZone) {
    setFormMode("edit");
    setEditingZone(zone);
    setFormError(null);
    setFormOpen(true);
  }

  function openDeleteDialog(zone: HostedZone) {
    setDeletingZone(zone);
    setDeleteError(null);
    setDeleteOpen(true);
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
      setDeletingZone(null);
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
        await createHostedZone({
          name: values.name,
          description: values.description || null,
          zone_type: values.zone_type,
        });
        setToast({ type: "success", text: "Hosted zone created successfully." });
      } else if (editingZone) {
        await updateHostedZone(editingZone.id, {
          name: values.name,
          description: values.description || null,
          zone_type: values.zone_type,
          is_active: values.is_active,
        });
        setToast({ type: "success", text: "Hosted zone updated successfully." });
      }
      setFormOpen(false);
      await loadZones(formMode === "create" ? 0 : skip, filters);
      if (formMode === "create") {
        setSkip(0);
      }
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
    if (!deletingZone || deleteSubmitting) {
      return;
    }
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      await deleteHostedZone(deletingZone.id);
      setToast({ type: "success", text: "Hosted zone deleted successfully." });
      setDeleteOpen(false);
      setDeletingZone(null);
      await loadZones(skip, filters);
    } catch (error) {
      setDeleteError(
        error instanceof ApiError
          ? error.detail
          : "Unable to delete hosted zone."
      );
    } finally {
      setDeleteSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-aws-sidebar-border pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-aws-text-secondary">
          Route 53
        </p>
        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-aws-text">Hosted zones</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-aws-text-secondary">
              Create and manage containers for DNS records that define how to
              route traffic for your domains.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center bg-aws-orange px-3 py-2 text-sm font-semibold text-aws-squid-ink hover:bg-aws-orange-dark"
          >
            Create hosted zone
          </button>
        </div>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <HostedZoneFilters
          values={filters}
          onChange={setFilters}
          disabled={formSubmitting || deleteSubmitting}
        />
        <HostedZonesTable
          zones={zones}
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
        open={deleteOpen}
        zone={deletingZone}
        submitting={deleteSubmitting}
        error={deleteError}
        onCancel={() => {
          if (!deleteSubmitting) {
            setDeleteOpen(false);
            setDeletingZone(null);
          }
        }}
        onConfirm={handleDeleteConfirm}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
