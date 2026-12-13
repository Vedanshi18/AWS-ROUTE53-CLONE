import { API_BASE_URL } from "@/lib/config";

export type UserProfile = {
  id: number;
  email: string;
};

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function parseDetail(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "Request failed";
  }

  const detail = (payload as { detail?: unknown }).detail;

  if (typeof detail === "string") {
    return detail;
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return null;
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join(", ");
    }
  }

  return "Request failed";
}

type ApiFetchOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
};

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const { body, headers, ...rest } = options;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      credentials: "include",
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(0, "Request timed out. Is the backend running?");
    }
    throw new ApiError(0, "Unable to reach the API. Is the backend running?");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(response.status, parseDetail(payload));
  }

  return payload as T;
}

export function loginRequest(email: string, password: string) {
  return apiFetch<UserProfile>("/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export function logoutRequest() {
  return apiFetch<{ message: string }>("/auth/logout", {
    method: "POST",
  });
}

export function getMeRequest(options: { signal?: AbortSignal } = {}) {
  return apiFetch<UserProfile>("/auth/me", {
    method: "GET",
    signal: options.signal,
  });
}

export type ZoneType = "public" | "private";
export type SortBy = "name" | "created_at";
export type SortOrder = "asc" | "desc";

export type HostedZone = {
  id: number;
  name: string;
  description: string | null;
  zone_type: ZoneType | string;
  is_active: boolean;
  created_at: string | null;
};

export type HostedZoneListResponse = {
  items: HostedZone[];
  total: number;
  skip: number;
  limit: number;
};

export type HostedZoneCreatePayload = {
  name: string;
  description?: string | null;
  zone_type?: ZoneType;
};

export type HostedZoneUpdatePayload = {
  name?: string;
  description?: string | null;
  zone_type?: ZoneType;
  is_active?: boolean;
};

export type HostedZoneListParams = {
  search?: string;
  zone_type?: ZoneType;
  is_active?: boolean;
  skip?: number;
  limit?: number;
  sort_by?: SortBy;
  sort_order?: SortOrder;
};

function toQueryString(params: HostedZoneListParams): string {
  const query = new URLSearchParams();

  if (params.search) {
    query.set("search", params.search);
  }
  if (params.zone_type) {
    query.set("zone_type", params.zone_type);
  }
  if (params.is_active !== undefined) {
    query.set("is_active", String(params.is_active));
  }
  if (params.skip !== undefined) {
    query.set("skip", String(params.skip));
  }
  if (params.limit !== undefined) {
    query.set("limit", String(params.limit));
  }
  if (params.sort_by) {
    query.set("sort_by", params.sort_by);
  }
  if (params.sort_order) {
    query.set("sort_order", params.sort_order);
  }

  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export function listHostedZones(params: HostedZoneListParams = {}) {
  return apiFetch<HostedZoneListResponse>(
    `/hosted-zones${toQueryString(params)}`,
    { method: "GET" }
  );
}

export function getHostedZone(zoneId: number) {
  return apiFetch<HostedZone>(`/hosted-zones/${zoneId}`, {
    method: "GET",
  });
}

export function createHostedZone(payload: HostedZoneCreatePayload) {
  return apiFetch<HostedZone>("/hosted-zones", {
    method: "POST",
    body: payload,
  });
}

export function updateHostedZone(
  zoneId: number,
  payload: HostedZoneUpdatePayload
) {
  return apiFetch<HostedZone>(`/hosted-zones/${zoneId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteHostedZone(zoneId: number) {
  return apiFetch<{ message: string }>(`/hosted-zones/${zoneId}`, {
    method: "DELETE",
  });
}

export const DNS_RECORD_TYPES = [
  "A",
  "AAAA",
  "CNAME",
  "TXT",
  "MX",
  "NS",
  "PTR",
  "SRV",
  "CAA",
] as const;

export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number];

export type DnsRecord = {
  id: number;
  name: string;
  record_type: DnsRecordType | string;
  value: string;
  ttl: number;
  zone_id: number;
  created_at: string | null;
};

export type DnsRecordListResponse = {
  items: DnsRecord[];
  total: number;
  skip: number;
  limit: number;
};

export type DnsRecordCreatePayload = {
  name: string;
  record_type: DnsRecordType;
  value: string;
  ttl?: number;
};

export type DnsRecordUpdatePayload = {
  name?: string;
  record_type?: DnsRecordType;
  value?: string;
  ttl?: number;
};

export type DnsRecordListParams = {
  search?: string;
  record_type?: DnsRecordType;
  skip?: number;
  limit?: number;
  sort_by?: SortBy;
  sort_order?: SortOrder;
};

function toDnsRecordQueryString(params: DnsRecordListParams): string {
  const query = new URLSearchParams();

  if (params.search) {
    query.set("search", params.search);
  }
  if (params.record_type) {
    query.set("record_type", params.record_type);
  }
  if (params.skip !== undefined) {
    query.set("skip", String(params.skip));
  }
  if (params.limit !== undefined) {
    query.set("limit", String(params.limit));
  }
  if (params.sort_by) {
    query.set("sort_by", params.sort_by);
  }
  if (params.sort_order) {
    query.set("sort_order", params.sort_order);
  }

  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export function listDnsRecords(
  zoneId: number,
  params: DnsRecordListParams = {}
) {
  return apiFetch<DnsRecordListResponse>(
    `/hosted-zones/${zoneId}/records${toDnsRecordQueryString(params)}`,
    { method: "GET" }
  );
}

export function getDnsRecord(zoneId: number, recordId: number) {
  return apiFetch<DnsRecord>(`/hosted-zones/${zoneId}/records/${recordId}`, {
    method: "GET",
  });
}

export function createDnsRecord(
  zoneId: number,
  payload: DnsRecordCreatePayload
) {
  return apiFetch<DnsRecord>(`/hosted-zones/${zoneId}/records`, {
    method: "POST",
    body: payload,
  });
}

export type BindImportIssue = {
  line: number;
  message: string;
  raw?: string | null;
};

export type BindImportConflict = {
  line: number;
  name: string;
  record_type: string;
  reason: string;
  raw?: string | null;
};

export type BindImportResponse = {
  success: boolean;
  imported: number;
  message: string;
  issues: BindImportIssue[];
  conflicts: BindImportConflict[];
};

/**
 * Atomic BIND import: one request, all-or-nothing on the server.
 * Canonical path: POST /hosted-zones/{zoneId}/records/import
 */
export function importBindZoneFile(zoneId: number, zoneFile: string) {
  return apiFetch<BindImportResponse>(
    `/hosted-zones/${zoneId}/records/import`,
    {
      method: "POST",
      body: { zone_file: zoneFile },
    }
  );
}

export function updateDnsRecord(
  zoneId: number,
  recordId: number,
  payload: DnsRecordUpdatePayload
) {
  return apiFetch<DnsRecord>(
    `/hosted-zones/${zoneId}/records/${recordId}`,
    {
      method: "PATCH",
      body: payload,
    }
  );
}

export function deleteDnsRecord(zoneId: number, recordId: number) {
  return apiFetch<{ message: string }>(
    `/hosted-zones/${zoneId}/records/${recordId}`,
    { method: "DELETE" }
  );
}
