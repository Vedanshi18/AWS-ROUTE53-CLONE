import { Suspense } from "react";
import DnsRecordsPageClient from "@/components/dns-records/DnsRecordsPageClient";

export default function DnsRecordsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <p className="text-sm text-aws-text-secondary">Loading DNS records…</p>
        </div>
      }
    >
      <DnsRecordsPageClient />
    </Suspense>
  );
}