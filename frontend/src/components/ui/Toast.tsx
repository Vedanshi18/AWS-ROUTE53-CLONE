"use client";

export type ToastMessage = {
  type: "success" | "error";
  text: string;
};

type ToastProps = {
  toast: ToastMessage | null;
  onClose: () => void;
};

export default function Toast({ toast, onClose }: ToastProps) {
  if (!toast) {
    return null;
  }

  const isSuccess = toast.type === "success";

  return (
    <div
      className={`fixed right-4 bottom-4 z-[60] max-w-sm border px-4 py-3 text-sm shadow-md ${
        isSuccess
          ? "border-aws-success-border bg-aws-success-bg text-aws-success-text"
          : "border-aws-danger-border bg-aws-danger-bg text-aws-danger-text"
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <p className="flex-1 leading-5">{toast.text}</p>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold uppercase tracking-wide opacity-70 hover:opacity-100"
          aria-label="Dismiss notification"
        >
          Close
        </button>
      </div>
    </div>
  );
}
