import { cookies } from "next/headers";

type ApiEnvelope<T> = {
  code: number;
  message: string;
  request_id?: string;
  trace_id?: string;
  data: T;
};

export const API_BASE_URL =
  process.env.API_BASE_URL ?? "http://183.240.197.189:19527/api/v1";

export const USER_ACCESS_TOKEN_COOKIE = "ima_access_token";
export const USER_REFRESH_TOKEN_COOKIE = "ima_refresh_token";
export const USER_AUTH_COOKIE = "ima_auth";
export const USER_DISPLAY_NAME_COOKIE = "ima_user_display_name";

export const ADMIN_ACCESS_TOKEN_COOKIE = "ima_admin_access_token";
export const ADMIN_REFRESH_TOKEN_COOKIE = "ima_admin_refresh_token";
export const ADMIN_AUTH_COOKIE = "ima_admin_auth";

export class ApiError extends Error {
  status: number;
  code?: number;
  constructor(message: string, status: number, code?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function getAdminAccessToken() {
  const cookieStore = await cookies();
  return cookieStore.get(ADMIN_ACCESS_TOKEN_COOKIE)?.value ?? "";
}

export async function getUserAccessToken() {
  const cookieStore = await cookies();
  return cookieStore.get(USER_ACCESS_TOKEN_COOKIE)?.value ?? "";
}

export async function getSessionAccessToken() {
  const cookieStore = await cookies();
  return (
    cookieStore.get(ADMIN_ACCESS_TOKEN_COOKIE)?.value ??
    cookieStore.get(USER_ACCESS_TOKEN_COOKIE)?.value ??
    ""
  );
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit & { admin?: boolean; user?: boolean; session?: boolean } = {}
) {
  const url = `${API_BASE_URL}${path}`;
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");

  if (init.admin) {
    const token = await getAdminAccessToken();
    if (!token) throw new ApiError("missing admin token", 401, 401001);
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (init.user) {
    const token = await getUserAccessToken();
    if (!token) throw new ApiError("missing token", 401, 401001);
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (init.session) {
    const token = await getSessionAccessToken();
    if (!token) throw new ApiError("missing token", 401, 401001);
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json")) {
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new ApiError(text || response.statusText, response.status);
    }
    throw new ApiError("unexpected response", response.status);
  }

  const json = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || json.code !== 0) {
    throw new ApiError(json.message || "request failed", response.status, json.code);
  }
  return json.data;
}
