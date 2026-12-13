"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SIDE_NAV_SECTIONS,
  isActivePath,
} from "@/components/console/nav-config";

type SideNavProps = {
  open: boolean;
  onClose: () => void;
};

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
        className={`fixed top-10 bottom-0 left-0 z-40 flex w-[280px] flex-col border-r border-aws-sidebar-border bg-aws-sidebar transition-transform lg:static lg:top-auto lg:z-0 lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Route 53 navigation"
      >
        <div className="border-b border-aws-sidebar-border px-5 py-4">
          <p className="text-base font-bold text-aws-text">Route 53</p>
          <p className="mt-0.5 text-xs text-aws-text-secondary">
            Scalable Domain Name System
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto py-2">
          {SIDE_NAV_SECTIONS.map((section, sectionIndex) => (
            <div key={section.id} className="mb-1">
              {sectionIndex > 0 ? (
                <div
                  className="mx-4 my-2 border-t border-aws-sidebar-border"
                  role="separator"
                />
              ) : null}
              {section.title ? (
                <p className="px-5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-aws-text-secondary">
                  {section.title}
                </p>
              ) : null}
              <ul className="px-2">
                {section.items.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className={`flex items-center border-l-[3px] px-3 py-2 text-sm transition-colors ${
                          active
                            ? "border-aws-orange bg-aws-nav-active-bg font-bold text-aws-text"
                            : "border-transparent text-aws-text hover:bg-aws-nav-hover-bg"
                        }`}
                        aria-current={active ? "page" : undefined}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
