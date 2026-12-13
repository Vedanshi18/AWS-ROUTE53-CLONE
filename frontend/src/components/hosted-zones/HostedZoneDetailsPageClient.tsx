"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useBreadcrumbSetLabelOptional } from "@/components/console/BreadcrumbOverrideContext";
import DnsRecordsPageClient from "@/components/dns-records/DnsRecordsPageClient";
import DeleteZoneDialog from "@/components/hosted-zones/DeleteZoneDialog";
import HostedZoneFormModal, {
  type HostedZoneFormValues,
} from "@/components/hosted-zones/HostedZoneFormModal";
import { useEscapeShortcut } from "@/components/shortcuts/ShortcutsProvider";
import Toast, { type ToastMessage } from "@/components/ui/Toast";
import {
  ApiError,
  deleteHostedZone,
  getHostedZone,
  listDnsRecords,
  updateHostedZone,
  type DnsRecord,
  type HostedZone,
} from "@/lib/api";
import { resolveNameServers } from "@/lib/name-servers";

type DetailTab = "records" | "dnssec" | "tags";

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

function formatCreatedAt(value: string | null) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

export default function HostedZoneDetailsPageClient() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const zoneId = parseZoneId(params?.zoneId);

  const tabParam = searchParams.get("tab");
  const tabFromUrl: DetailTab =
    tabParam === "dnssec" || tabParam === "tags" ? tabParam : "records";
  const [activeTab, setActiveTab] = useState<DetailTab>(tabFromUrl);

  // Keep local tab in sync when the URL changes (back/forward). Clicks update
  // local state immediately via setTab, so this does not fight optimistic UI.
  useEffect(() => {
    const handle = window.setTimeout(() => setActiveTab(tabFromUrl), 0);
    return () => window.clearTimeout(handle);
  }, [tabFromUrl]);

  const [zone, setZone] = useState<HostedZone | null>(null);
  const [zoneLoading, setZoneLoading] = useState(zoneId !== null);
  const [zoneError, setZoneError] = useState<string | null>(
    zoneId === null ? "Invalid hosted zone ID." : null
  );
  const [nsRecords, setNsRecords] = useState<DnsRecord[]>([]);
  const [recordTotal, setRecordTotal] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [copiedServer, setCopiedServer] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // AWS references commonly show details collapsed so Records stay primary.
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const setBreadcrumbLabel = useBreadcrumbSetLabelOptional();

  const refreshZoneStats = useCallback(async (id: number) => {
    try {
      const [recordsPage, nsPage] = await Promise.all([
        listDnsRecords(id, { skip: 0, limit: 1 }),
        listDnsRecords(id, {
          record_type: "NS",
          skip: 0,
          limit: 100,
          sort_by: "name",
          sort_order: "asc",
        }),
      ]);
      setRecordTotal(recordsPage.total);
      setNsRecords(nsPage.items);
    } catch {
      // Keep existing stats on soft refresh failure.
    }
  }, []);

  const loadZone = useCallback(async (id: number) => {
    setZoneLoading(true);
    setZoneError(null);
    try {
      const zoneResponse = await getHostedZone(id);
      setZone(zoneResponse);
      await refreshZoneStats(id);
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
  }, [refreshZoneStats]);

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
    if (!setBreadcrumbLabel || zoneId === null || !zone?.name) {
      return;
    }
    const key = `hosted-zone:${zoneId}`;
    setBreadcrumbLabel(key, zone.name);
    return () => {
      setBreadcrumbLabel(key, null);
    };
  }, [setBreadcrumbLabel, zoneId, zone?.name]);

  const openEdit = useCallback(() => {
    setFormError(null);
    setFormOpen(true);
  }, []);

  useEscapeShortcut(formOpen, () => {
    if (!formSubmitting) {
      setFormOpen(false);
    }
  });
  useEscapeShortcut(deleteOpen, () => {
    if (!deleteSubmitting) {
      setDeleteOpen(false);
    }
  });

  function setTab(tab: DetailTab) {
    if (!zoneId) {
      return;
    }
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams.toString());
    if (tab === "records") {
      next.delete("tab");
    } else {
      next.set("tab", tab);
    }
    const query = next.toString();
    router.replace(
      `/hosted-zones/${zoneId}${query ? `?${query}` : ""}`,
      { scroll: false }
    );
  }

  async function handleFormSubmit(values: HostedZoneFormValues) {
    if (!zone || formSubmitting) {
      return;
    }
    setFormSubmitting(true);
    setFormError(null);
    try {
      const updated = await updateHostedZone(zone.id, {
        name: values.name,
        description: values.description || null,
        zone_type: values.zone_type,
        is_active: values.is_active,
      });
      setZone(updated);
      setFormOpen(false);
      setToast({ type: "success", text: "Hosted zone updated successfully." });
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? error.detail
          : "Unable to update hosted zone."
      );
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!zone || deleteSubmitting) {
      return;
    }
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      await deleteHostedZone(zone.id);
      setToast({ type: "success", text: "Hosted zone deleted successfully." });
      router.replace("/hosted-zones");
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

  async function copyServer(server: string) {
    try {
      await navigator.clipboard.writeText(server);
      setCopiedServer(server);
      window.setTimeout(() => setCopiedServer(null), 1500);
    } catch {
      setToast({ type: "error", text: "Unable to copy name server." });
    }
  }

  if (zoneLoading) {
    return (
      <p className="text-sm text-aws-text-secondary">Loading hosted zone…</p>
    );
  }

  if (!zone || zoneId === null) {
    return (
      <div className="border border-aws-danger-border bg-aws-danger-bg px-4 py-6 text-sm text-aws-danger-text">
        <p className="font-semibold">Unable to open hosted zone</p>
        <p className="mt-2">
          {zoneError ??
            "This hosted zone could not be found or you do not have access to it."}
        </p>
        <Link
          href="/hosted-zones"
          className="mt-4 inline-flex text-aws-link hover:underline"
        >
          Return to Hosted zones
        </Link>
      </div>
    );
  }

  const { servers, source } = resolveNameServers(zone, nsRecords);
  const typeLabel =
    zone.zone_type === "private" ? "Private hosted zone" : "Public hosted zone";

  const recordsTabLabel =
    typeof recordTotal === "number" ? `Records (${recordTotal})` : "Records";

  return (
    <div className="space-y-3">
      <header className="pb-1">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-aws-text">{zone.name}</h1>
              <span className="inline-flex items-center border border-aws-info-border bg-aws-info-bg px-1.5 py-0.5 text-xs font-semibold text-aws-info-text">
                {zone.zone_type === "private" ? "Private" : "Public"}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="aws-btn-normal"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
              disabled={formSubmitting || deleteSubmitting}
            >
              Delete zone
            </button>
            <Link href="/hosted-zones" className="aws-btn-normal">
              Hosted zones
            </Link>
          </div>
        </div>
      </header>

      <section className="border border-aws-sidebar-border bg-aws-content">
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left hover:bg-aws-nav-hover-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-aws-focus"
            aria-expanded={detailsExpanded}
            aria-controls="hosted-zone-details-panel"
            id="hosted-zone-details-toggle"
            onClick={() => setDetailsExpanded((open) => !open)}
          >
            <span
              className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-aws-text"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 16 16"
                width="12"
                height="12"
                fill="currentColor"
                className={`transition-transform ${
                  detailsExpanded ? "rotate-90" : ""
                }`}
              >
                <path d="M6 3.5 11 8 6 12.5z" />
              </svg>
            </span>
            <span className="text-sm font-bold text-aws-text">
              Hosted zone details
            </span>
            <span className="sr-only">
              {detailsExpanded ? ", expanded" : ", collapsed"}
            </span>
          </button>
          <div className="flex items-center pr-2">
            <button
              type="button"
              className="aws-btn-normal !min-h-[28px] !px-3 !text-sm"
              onClick={openEdit}
              disabled={formSubmitting || deleteSubmitting}
            >
              Edit hosted zone
            </button>
          </div>
        </div>
        {detailsExpanded ? (
          <div
            id="hosted-zone-details-panel"
            role="region"
            aria-labelledby="hosted-zone-details-toggle"
            className="grid gap-4 border-t border-aws-sidebar-border px-3 py-3 md:grid-cols-3"
          >
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-aws-text-secondary">
                  Hosted zone ID
                </dt>
                <dd className="font-mono text-aws-text">{zone.id}</dd>
              </div>
              <div>
                <dt className="text-xs text-aws-text-secondary">Comment</dt>
                <dd className="text-aws-text">
                  {zone.description?.trim() ? zone.description : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-aws-text-secondary">Status</dt>
                <dd className="text-aws-text">
                  {zone.is_active ? "Active" : "Inactive"}
                </dd>
              </div>
            </dl>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs text-aws-text-secondary">Type</dt>
                <dd className="text-aws-text">{typeLabel}</dd>
              </div>
              <div>
                <dt className="text-xs text-aws-text-secondary">Record count</dt>
                <dd className="text-aws-text">
                  {typeof recordTotal === "number" ? recordTotal : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-aws-text-secondary">Created</dt>
                <dd className="text-aws-text">
                  {formatCreatedAt(zone.created_at)}
                </dd>
              </div>
            </dl>
            <div>
              <h2 className="text-xs font-semibold text-aws-text-secondary">
                Name servers
              </h2>
              {source === "records" ? (
                <p className="mt-1 text-xs text-aws-text-secondary">
                  From NS records in this hosted zone.
                </p>
              ) : (
                <p className="mt-1 text-xs text-aws-warning-text">
                  Mock placeholders only — not AWS-assigned name servers.
                </p>
              )}
              <ul className="mt-2 space-y-1">
                {servers.map((server) => (
                  <li
                    key={server}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="min-w-0 truncate font-mono text-aws-text">
                      {server}
                      {source === "placeholder" ? (
                        <span className="ml-1.5 align-middle text-[10px] font-bold uppercase tracking-wide text-aws-warning-text">
                          Mock
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className="aws-btn-link !min-h-0 shrink-0 !px-1 !text-xs"
                      onClick={() => void copyServer(server)}
                    >
                      {copiedServer === server ? "Copied" : "Copy"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </section>

      <div className="border-b border-aws-sidebar-border">
        <nav className="-mb-px flex flex-wrap gap-1" aria-label="Hosted zone tabs">
          {(
            [
              ["records", recordsTabLabel],
              ["dnssec", "DNSSEC signing"],
              ["tags", "Hosted zone tags"],
            ] as const
          ).map(([id, label]) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`border-b-2 px-3 py-2 text-sm font-bold ${
                  selected
                    ? "border-aws-orange text-aws-text"
                    : "border-transparent text-aws-text-secondary hover:text-aws-text"
                }`}
                aria-current={selected ? "page" : undefined}
              >
                {label}
              </button>
            );
          })}
        </nav>
      </div>

      {activeTab === "records" ? (
        <DnsRecordsPageClient
          embedded
          zoneIdOverride={zone.id}
          zoneOverride={zone}
          onRecordsChanged={() => {
            void refreshZoneStats(zone.id);
          }}
        />
      ) : null}

      {activeTab === "dnssec" ? (
        <div className="border border-dashed border-aws-sidebar-border bg-aws-content px-3 py-6">
          <h3 className="text-sm font-bold text-aws-text">DNSSEC signing</h3>
          <p className="mt-2 max-w-2xl text-sm text-aws-text-secondary">
            DNSSEC signing is not implemented in this Route 53 clone. This tab
            is a Coming Soon placeholder permitted by the assignment.
          </p>
          <p className="mt-3 text-sm font-medium text-aws-orange-dark">
            Coming soon
          </p>
        </div>
      ) : null}

      {activeTab === "tags" ? (
        <div className="border border-dashed border-aws-sidebar-border bg-aws-content px-3 py-6">
          <h3 className="text-sm font-bold text-aws-text">Hosted zone tags</h3>
          <p className="mt-2 max-w-2xl text-sm text-aws-text-secondary">
            Resource tagging is not implemented in this clone. This tab is a
            Coming Soon placeholder.
          </p>
          <p className="mt-3 text-sm font-medium text-aws-orange-dark">
            Coming soon
          </p>
        </div>
      ) : null}

      <HostedZoneFormModal
        key={formOpen ? `edit-${zone.id}` : "edit-closed"}
        open={formOpen}
        mode="edit"
        initialZone={zone}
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
        key={deleteOpen ? `delete-${zone.id}` : "delete-closed"}
        open={deleteOpen}
        zones={[zone]}
        submitting={deleteSubmitting}
        error={deleteError}
        onCancel={() => {
          if (!deleteSubmitting) {
            setDeleteOpen(false);
          }
        }}
        onConfirm={handleDeleteConfirm}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
