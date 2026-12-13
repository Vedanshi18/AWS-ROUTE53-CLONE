import { redirect } from "next/navigation";

type PageProps = {
  params: Promise<{ zoneId: string }>;
};

export const instant = false;

/** Keep deep links working; records live on the zone details Records tab. */
export default async function HostedZoneRecordsRedirectPage({
  params,
}: PageProps) {
  const { zoneId } = await params;
  redirect(`/hosted-zones/${zoneId}`);
}
