"use client";

import { useEffect } from "react";
import { useFlashbar, type FlashType } from "./FlashbarProvider";

const AUTO_DISMISS_MS: Partial<Record<FlashType, number>> = {
  success: 8000,
  info: 10000,
};

const TYPE_STYLES: Record<
  FlashType,
  { container: string; label: string }
> = {
  success: {
    container:
      "border-aws-success-border bg-aws-success-bg text-aws-success-text",
    label: "Success",
  },
  error: {
    container: "border-aws-danger-border bg-aws-danger-bg text-aws-danger-text",
    label: "Error",
  },
  info: {
    container: "border-aws-info-border bg-aws-info-bg text-aws-info-text",
    label: "Info",
  },
  warning: {
    container:
      "border-aws-warning-border bg-aws-warning-bg text-aws-warning-text",
    label: "Warning",
  },
};

export default function Flashbar() {
  const { flashes, dismissFlash } = useFlashbar();

  useEffect(() => {
    const timers = flashes
      .map((flash) => {
        const delay = AUTO_DISMISS_MS[flash.type];
        if (!delay) {
          return null;
        }
        return window.setTimeout(() => dismissFlash(flash.id), delay);
      })
      .filter((timer): timer is number => timer !== null);
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
    };
  }, [flashes, dismissFlash]);

  if (flashes.length === 0) {
    return null;
  }

  return (
    <div
      className="flex flex-col gap-2"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {flashes.map((flash) => {
        const styles = TYPE_STYLES[flash.type];
        return (
          <div
            key={flash.id}
            className={`flex items-start gap-3 border-l-4 border px-3 py-2 text-sm ${styles.container}`}
            role="status"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide">
                {styles.label}
              </p>
              <p className="mt-0.5 leading-5">{flash.text}</p>
            </div>
            <button
              type="button"
              onClick={() => dismissFlash(flash.id)}
              className="shrink-0 text-xs font-semibold uppercase tracking-wide opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              Dismiss
            </button>
          </div>
        );
      })}
    </div>
  );
}
