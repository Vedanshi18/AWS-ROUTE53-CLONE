"use client";

type TopHeaderProps = {
  onMenuClick: () => void;
};

export default function TopHeader({ onMenuClick }: TopHeaderProps) {
  return (
    <header className="sticky top-0 z-50 flex h-12 items-center border-b border-aws-squid-ink-dark bg-aws-squid-ink text-aws-header-text">
      <div className="flex h-full w-full items-center gap-3 px-3 sm:px-4">
        <button
          type="button"
          onClick={onMenuClick}
          className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/20 text-white lg:hidden"
          aria-label="Open navigation menu"
        >
          <span className="flex flex-col gap-1" aria-hidden="true">
            <span className="block h-0.5 w-4 bg-current" />
            <span className="block h-0.5 w-4 bg-current" />
            <span className="block h-0.5 w-4 bg-current" />
          </span>
        </button>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="text-sm font-semibold tracking-wide text-white">
            AWS
          </span>
          <span className="hidden h-4 w-px bg-white/25 sm:block" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">Route 53</p>
            <p className="hidden truncate text-[11px] text-aws-header-text sm:block">
              Scalable Domain Name System
            </p>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-3 text-xs sm:gap-4">
          <div className="hidden text-right md:block">
            <p className="text-[11px] uppercase tracking-wide text-aws-header-text">
              Region
            </p>
            <p className="font-medium text-white">Global</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-wide text-aws-header-text">
              Account
            </p>
            <p className="max-w-[140px] truncate font-medium text-white">
              demo@route53.local
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
