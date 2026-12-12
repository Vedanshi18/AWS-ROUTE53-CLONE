"use client";

type PaginationBarProps = {
  total: number;
  skip: number;
  limit: number;
  onPageChange: (nextSkip: number) => void;
  disabled?: boolean;
  itemLabel?: string;
};

export default function PaginationBar({
  total,
  skip,
  limit,
  onPageChange,
  disabled = false,
  itemLabel = "zones",
}: PaginationBarProps) {
  const currentPage = Math.floor(skip / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
  const from = total === 0 ? 0 : skip + 1;
  const to = Math.min(skip + limit, total);
  const canPrev = skip > 0 && !disabled;
  const canNext = skip + limit < total && !disabled;

  return (
    <div className="flex flex-col gap-2 border-t border-aws-sidebar-border px-4 py-3 text-xs text-aws-text-secondary sm:flex-row sm:items-center sm:justify-between">
      <span>
        Showing {from}-{to} of {total} {itemLabel}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => onPageChange(Math.max(0, skip - limit))}
          className="border border-aws-sidebar-border bg-aws-content px-2.5 py-1.5 font-medium text-aws-text disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <span className="min-w-[4.5rem] text-center text-aws-text">
          Page {currentPage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={!canNext}
          onClick={() => onPageChange(skip + limit)}
          className="border border-aws-sidebar-border bg-aws-content px-2.5 py-1.5 font-medium text-aws-text disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  );
}
