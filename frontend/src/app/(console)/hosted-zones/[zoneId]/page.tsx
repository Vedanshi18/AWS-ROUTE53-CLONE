import { Suspense } from "react";
import HostedZoneDetailsPageClient from "@/components/hosted-zones/HostedZoneDetailsPageClient";

/**
 * Zone details are fully client-fetched behind auth. Instant-navigation
 * validation cannot prerender meaningful content here; opt out explicitly
 * rather than forcing a fake static shell.
 */
export const instant = false;

export default function HostedZoneDetailsPage() {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-aws-text-secondary">Loading hosted zone…</p>
      }
    >
      <HostedZoneDetailsPageClient />
    </Suspense>
  );
}
