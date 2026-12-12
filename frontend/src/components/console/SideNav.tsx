"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/hosted-zones", label: "Hosted zones" },
  { href: "/health-checks", label: "Health checks" },
  { href: "/traffic-policies", label: "Traffic policies" },
  { href: "/resolver", label: "Resolver" },
  { href: "/profiles", label: "Profiles" },
] as const;

type SideNavProps = {
  open: boolean;
  onClose: () => void;
};

function isActivePath(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function SideNav({ open, onClose }: SideNavProps) {
  const pathname = usePathname();

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-black/40 transition-opacity lg:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
        aria-hidden={!open}
      />

      <aside
        className={`fixed top-12 bottom-0 left-0 z-40 flex w-64 flex-col border-r border-aws-sidebar-border bg-aws-sidebar transition-transform lg:static lg:top-auto lg:z-0 lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Route 53 navigation"
      >
        <div className="border-b border-aws-sidebar-border px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-aws-text-secondary">
            Route 53
          </p>
          <p className="mt-1 text-sm font-medium text-aws-text">DNS management</p>
        </div>

        <nav className="flex-1 overflow-y-auto py-2">
          <ul className="space-y-0.5 px-2">
            {NAV_ITEMS.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    className={`flex items-center border-l-4 px-3 py-2 text-sm transition-colors ${
                      active
                        ? "border-aws-orange bg-aws-content font-semibold text-aws-text"
                        : "border-transparent text-aws-text-secondary hover:bg-aws-content/70 hover:text-aws-text"
                    }`}
                    aria-current={active ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}
