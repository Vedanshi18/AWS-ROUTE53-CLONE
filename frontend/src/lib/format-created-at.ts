/**
 * Format API created_at values for display in Asia/Kolkata (IST).
 *
 * Backend timestamps are typically timezone-naive UTC. Append Z only when the
 * string has no offset/Z so they are not treated as local time. Values that
 * already include Z or an explicit offset are parsed as-is (no double shift).
 */
export function formatCreatedAt(value: string | null): string {
  if (!value) {
    return "—";
  }

  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const date = new Date(hasTimezone ? value : `${value}Z`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
  });
}
