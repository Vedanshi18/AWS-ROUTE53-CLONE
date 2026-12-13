export type ConsoleNavLink = {
  href: string;
  label: string;
};

export type ConsoleNavSection = {
  id: string;
  title?: string;
  items: ConsoleNavLink[];
};

/** Grouped Route 53 service navigation (Cloudscape-style sections). */
export const SIDE_NAV_SECTIONS: ConsoleNavSection[] = [
  {
    id: "overview",
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/hosted-zones", label: "Hosted zones" },
    ],
  },
  {
    id: "traffic",
    title: "Traffic management",
    items: [{ href: "/traffic-policies", label: "Traffic policies" }],
  },
  {
    id: "availability",
    title: "Availability monitoring",
    items: [{ href: "/health-checks", label: "Health checks" }],
  },
  {
    id: "resolver",
    title: "Resolver",
    items: [
      { href: "/resolver", label: "Resolver" },
      { href: "/profiles", label: "Profiles" },
    ],
  },
];

/** Flat list used by Services menu and search suggestions. */
export const ALL_CONSOLE_LINKS: ConsoleNavLink[] = SIDE_NAV_SECTIONS.flatMap(
  (section) => section.items
);

export function isActivePath(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
