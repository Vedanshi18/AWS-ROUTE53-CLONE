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
  } catch {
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

export function getMeRequest() {
  return apiFetch<UserProfile>("/auth/me", {
    method: "GET",
  });
}
