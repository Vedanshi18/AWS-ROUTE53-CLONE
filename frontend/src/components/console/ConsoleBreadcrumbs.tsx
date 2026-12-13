"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBreadcrumbLabelsOptional } from "@/components/console/BreadcrumbOverrideContext";

type Crumb = {
  label: string;
  href?: string;
};

const SECTION_LABELS: Record<string, string> = {
  "hosted-zones": "Hosted zones",
  records: "Records",
  "health-checks": "Health checks",
  "traffic-policies": "Traffic policies",
  resolver: "Resolver",
  profiles: "Profiles",
};

function buildCrumbs(
  pathname: string,
  labels: Record<string, string>
): Crumb[] {
  const crumbs: Crumb[] = [{ label: "Route 53", href: "/" }];

  if (pathname === "/") {
    crumbs.push({ label: "Dashboard" });
    return crumbs;
  }

  const parts = pathname.split("/").filter(Boolean);

  if (parts[0] === "hosted-zones") {
    crumbs.push({ label: "Hosted zones", href: "/hosted-zones" });

    if (parts.length === 1) {
      return crumbs;
    }

    const zoneId = parts[1];
    const zoneLabel = labels[`hosted-zone:${zoneId}`] ?? `Hosted zone ${zoneId}`;

    if (parts[2] === "records") {
      crumbs.push({
        label: zoneLabel,
        href: `/hosted-zones/${zoneId}`,
      });
      crumbs.push({ label: "Records" });
      return crumbs;
    }

    crumbs.push({ label: zoneLabel });
    return crumbs;
  }

  const section = parts[0];
  const label = SECTION_LABELS[section] ?? section;
  crumbs.push({ label });
  return crumbs;
}

export default function ConsoleBreadcrumbs() {
  const pathname = usePathname() || "/";
  const labels = useBreadcrumbLabelsOptional() ?? {};
  const crumbs = buildCrumbs(pathname, labels);

  return (
    <nav aria-label="Breadcrumbs" className="text-sm text-aws-breadcrumb">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
              {index > 0 ? (
                <span className="px-0.5 text-aws-text-secondary" aria-hidden="true">
                  /
                </span>
              ) : null}
              {crumb.href && !isLast ? (
                <Link
                  href={crumb.href}
                  className="text-aws-link hover:text-aws-link-hover hover:underline"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className={isLast ? "font-semibold text-aws-text" : undefined}
                  aria-current={isLast ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
