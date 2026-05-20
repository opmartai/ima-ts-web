import { cookies } from "next/headers";

type ApiEnvelope<T> = {
  code: number;
  message: string;
  request_id?: string;
  trace_id?: string;
  data: T;
};

function stripTrailingSlashes(value: string) {
  return value.replace(/\/+$/, "");
}

function normalizeApiBase(value: string) {
  return stripTrailingSlashes(value.trim());
}

export const API_BASE_URL = normalizeApiBase(
  process.env.API_BASE_URL ?? "http://127.0.0.1:4000/api/v1"
);
const API_FETCH_TIMEOUT_MS = Number(process.env.API_FETCH_TIMEOUT_MS ?? 12000);
const API_DEFAULT_TENANT_ID = process.env.API_TENANT_ID ?? process.env.DEFAULT_TENANT_ID ?? "";

export const USER_ACCESS_TOKEN_COOKIE = "ima_access_token";
export const USER_REFRESH_TOKEN_COOKIE = "ima_refresh_token";
export const USER_AUTH_COOKIE = "ima_auth";
export const USER_DISPLAY_NAME_COOKIE = "ima_user_display_name";
export const TENANT_ID_COOKIE = "ima_tenant_id";

export const ADMIN_ACCESS_TOKEN_COOKIE = "ima_admin_access_token";
export const ADMIN_REFRESH_TOKEN_COOKIE = "ima_admin_refresh_token";
export const ADMIN_AUTH_COOKIE = "ima_admin_auth";

export type ApiErrorCode = number | string;

export class ApiError extends Error {
  status: number;
  code?: ApiErrorCode;
  constructor(message: string, status: number, code?: ApiErrorCode) {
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

function parseJwtPayload(token: string) {
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, "=");
    const json = Buffer.from(padded, "base64").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function getTokenExpiryMs(token: string) {
  const payload = parseJwtPayload(token);
  const exp = payload?.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp) || exp <= 0) return 0;
  return exp * 1000;
}

function assertTokenUsable(token: string) {
  const expiresAt = getTokenExpiryMs(token);
  if (!expiresAt) return;
  const now = Date.now();
  const skewMs = 5_000;
  if (expiresAt <= now + skewMs) {
    throw new ApiError("token expired", 401, 401002);
  }
}

export function getTenantIdFromToken(token: string) {
  const payload = parseJwtPayload(token);
  if (!payload) return "";
  const candidates = [
    payload.tenantId,
    payload.tenant_id,
    payload.tid,
    payload["https://example.com/tenantId"],
  ];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) return item.trim();
  }
  return "";
}

function getTenantIdFromRecord(record: Record<string, unknown> | null) {
  if (!record) return "";
  const candidates = [
    record.tenantId,
    record.tenant_id,
    record.tenantID,
    record.tenant,
    record.id,
  ];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) return item.trim();
  }
  return "";
}

export function pickTenantIdFromAuthPayload(data: unknown) {
  const record = (data && typeof data === "object" ? data : null) as Record<string, unknown> | null;
  if (!record) return "";

  const tokenSet = readTokenSet(record);
  if (tokenSet?.accessToken) {
    const fromToken = getTenantIdFromToken(tokenSet.accessToken);
    if (fromToken) return fromToken;
  }

  const top = getTenantIdFromRecord(record);
  if (top) return top;

  const user =
    record.user && typeof record.user === "object"
      ? (record.user as Record<string, unknown>)
      : null;
  const fromUser = getTenantIdFromRecord(user);
  if (fromUser) return fromUser;

  const org =
    record.organization && typeof record.organization === "object"
      ? (record.organization as Record<string, unknown>)
      : null;
  const fromOrg = getTenantIdFromRecord(org);
  if (fromOrg) return fromOrg;

  return "";
}

export async function resolveTenantIdForToken(token: string) {
  const fromToken = getTenantIdFromToken(token);
  if (fromToken) return fromToken;

  const cookieStore = await cookies();
  const fromCookie = cookieStore.get(TENANT_ID_COOKIE)?.value ?? "";
  if (fromCookie) return fromCookie;

  return API_DEFAULT_TENANT_ID;
}

export function readTokenSet(data: unknown) {
  const record = (data && typeof data === "object" ? data : null) as Record<string, unknown> | null;
  if (!record) return null;

  const tokens =
    record.tokens && typeof record.tokens === "object"
      ? (record.tokens as Record<string, unknown>)
      : null;

  const accessToken =
    (typeof record.access_token === "string" && record.access_token) ||
    (typeof record.accessToken === "string" && record.accessToken) ||
    (tokens && typeof tokens.access_token === "string" && tokens.access_token) ||
    (tokens && typeof tokens.accessToken === "string" && tokens.accessToken) ||
    "";

  const refreshToken =
    (typeof record.refresh_token === "string" && record.refresh_token) ||
    (typeof record.refreshToken === "string" && record.refreshToken) ||
    (tokens && typeof tokens.refresh_token === "string" && tokens.refresh_token) ||
    (tokens && typeof tokens.refreshToken === "string" && tokens.refreshToken) ||
    "";

  const expiresIn =
    (typeof record.expires_in === "number" && record.expires_in) ||
    (typeof record.expiresInSeconds === "number" && record.expiresInSeconds) ||
    (tokens && typeof tokens.expires_in === "number" && tokens.expires_in) ||
    (tokens && typeof tokens.expiresInSeconds === "number" && tokens.expiresInSeconds) ||
    0;

  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken, expiresIn };
}

function extractErrorMessage(data: unknown) {
  const record = (data && typeof data === "object" ? data : null) as Record<string, unknown> | null;
  const message = record && typeof record.message === "string" ? record.message : "";
  return message || "request failed";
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
    assertTokenUsable(token);
    headers.set("Authorization", `Bearer ${token}`);
    const tenantId = await resolveTenantIdForToken(token);
    if (tenantId) headers.set("x-tenant-id", tenantId);
  }

  if (init.user) {
    const token = await getUserAccessToken();
    if (!token) throw new ApiError("missing token", 401, 401001);
    assertTokenUsable(token);
    headers.set("Authorization", `Bearer ${token}`);
    const tenantId = await resolveTenantIdForToken(token);
    if (tenantId) headers.set("x-tenant-id", tenantId);
  }

  if (init.session) {
    const token = await getSessionAccessToken();
    if (!token) throw new ApiError("missing token", 401, 401001);
    assertTokenUsable(token);
    headers.set("Authorization", `Bearer ${token}`);
    const tenantId = await resolveTenantIdForToken(token);
    if (tenantId) headers.set("x-tenant-id", tenantId);
  }

  const timeoutController = new AbortController();
  const shouldTimeout = Number.isFinite(API_FETCH_TIMEOUT_MS) && API_FETCH_TIMEOUT_MS > 0;
  const timeoutId = shouldTimeout
    ? setTimeout(() => timeoutController.abort(), API_FETCH_TIMEOUT_MS)
    : null;

  const signal =
    init.signal && typeof AbortSignal !== "undefined" && "any" in AbortSignal
      ? AbortSignal.any([init.signal, timeoutController.signal])
      : init.signal ?? timeoutController.signal;

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers, cache: "no-store", signal });
  } catch (error) {
    const err = error as { name?: string };
    if (err?.name === "AbortError") {
      const message = init.signal?.aborted ? "request aborted" : "request timeout";
      throw new ApiError(`${message}: ${url}`, 504, 504001);
    }
    throw error;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json")) {
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new ApiError(text || response.statusText, response.status);
    }
    throw new ApiError("unexpected response", response.status);
  }

  const json = (await response.json()) as unknown;

  const envelope =
    json &&
    typeof json === "object" &&
    typeof (json as Record<string, unknown>).code === "number"
      ? (json as ApiEnvelope<T>)
      : null;

  if (envelope) {
    if (!response.ok || envelope.code !== 0) {
      throw new ApiError(envelope.message || "request failed", response.status, envelope.code);
    }
    return envelope.data;
  }

  if (!response.ok) {
    const body = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
    const code = typeof body.code === "number" || typeof body.code === "string" ? body.code : undefined;
    throw new ApiError(extractErrorMessage(body), response.status, code);
  }

  return json as T;
}
