"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type BreadcrumbLabelsContextValue = Record<string, string>;

type BreadcrumbSetLabelContextValue = {
  setLabel: (key: string, label: string | null) => void;
};

/**
 * Split read/write contexts so calling setLabel does not change the setter
 * identity. Consumers that only write must depend on setLabel alone — otherwise
 * depending on a combined { labels, setLabel } value recreates on every label
 * update, re-runs effects, clears then re-sets labels, and hits max update depth.
 */
const BreadcrumbLabelsContext =
  createContext<BreadcrumbLabelsContextValue | null>(null);

const BreadcrumbSetLabelContext =
  createContext<BreadcrumbSetLabelContextValue | null>(null);

export function BreadcrumbOverrideProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [labels, setLabels] = useState<Record<string, string>>({});

  const setLabel = useCallback((key: string, label: string | null) => {
    setLabels((current) => {
      if (label === null || label.trim() === "") {
        if (!(key in current)) {
          return current;
        }
        const next = { ...current };
        delete next[key];
        return next;
      }
      const trimmed = label.trim();
      if (current[key] === trimmed) {
        return current;
      }
      return { ...current, [key]: trimmed };
    });
  }, []);

  const setLabelValue = useMemo(() => ({ setLabel }), [setLabel]);

  return (
    <BreadcrumbSetLabelContext.Provider value={setLabelValue}>
      <BreadcrumbLabelsContext.Provider value={labels}>
        {children}
      </BreadcrumbLabelsContext.Provider>
    </BreadcrumbSetLabelContext.Provider>
  );
}

export function useBreadcrumbOverride() {
  const labels = useContext(BreadcrumbLabelsContext);
  const setter = useContext(BreadcrumbSetLabelContext);
  if (labels === null || setter === null) {
    throw new Error(
      "useBreadcrumbOverride must be used within BreadcrumbOverrideProvider"
    );
  }
  return { labels, setLabel: setter.setLabel };
}

/** Optional hooks that no-op outside the provider (safe for tests). */
export function useBreadcrumbOverrideOptional() {
  const labels = useContext(BreadcrumbLabelsContext);
  const setter = useContext(BreadcrumbSetLabelContext);
  if (labels === null || setter === null) {
    return null;
  }
  return { labels, setLabel: setter.setLabel };
}

/** Stable setter-only hook for effects that publish breadcrumb labels. */
export function useBreadcrumbSetLabelOptional() {
  return useContext(BreadcrumbSetLabelContext)?.setLabel ?? null;
}

export function useBreadcrumbLabelsOptional() {
  return useContext(BreadcrumbLabelsContext);
}
