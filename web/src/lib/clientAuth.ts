"use client";

type FetchArgs = Parameters<typeof fetch>;

const CACHE_PREFIX = "expert_api_cache:";
const CACHE_INDEX_KEY = `${CACHE_PREFIX}index`;
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ITEMS = 80;

type CacheEntry = {
  status: number;
  statusText: string;
  contentType: string;
  body: string;
  expiresAt: number;
  savedAt: number;
};

const memoryCache = new Map<string, CacheEntry>();

function getMethod(init?: RequestInit) {
  return (init?.method ?? "GET").toUpperCase();
}

function cacheableUrl(input: FetchArgs[0]) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function shouldCache(input: FetchArgs[0], init?: RequestInit) {
  if (typeof window === "undefined") return false;
  if (getMethod(init) !== "GET") return false;
  if (init?.cache === "no-store" || init?.cache === "reload") return false;
  const url = cacheableUrl(input);
  return url.startsWith("/api/") && !url.includes("/api/auth/refresh");
}

function cacheKey(input: FetchArgs[0]) {
  return `${CACHE_PREFIX}${cacheableUrl(input)}`;
}

function readIndex() {
  try {
    const raw = window.sessionStorage.getItem(CACHE_INDEX_KEY);
    const items = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(items) ? items.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeIndex(items: string[]) {
  try {
    window.sessionStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(items.slice(-MAX_CACHE_ITEMS)));
  } catch {
    // ignore storage failures
  }
}

function rememberKey(key: string) {
  const index = readIndex().filter((item) => item !== key);
  index.push(key);
  while (index.length > MAX_CACHE_ITEMS) {
    const oldKey = index.shift();
    if (oldKey) {
      memoryCache.delete(oldKey);
      try {
        window.sessionStorage.removeItem(oldKey);
      } catch {
        // ignore storage failures
      }
    }
  }
  writeIndex(index);
}

function readCache(key: string) {
  const now = Date.now();
  const fromMemory = memoryCache.get(key);
  if (fromMemory && fromMemory.expiresAt > now) return fromMemory;
  if (fromMemory) memoryCache.delete(key);

  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    if (!entry || entry.expiresAt <= now || typeof entry.body !== "string") {
      window.sessionStorage.removeItem(key);
      return null;
    }
    memoryCache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

async function writeCache(key: string, response: Response) {
  if (!response.ok) return;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return;

  try {
    const body = await response.clone().text();
    const entry: CacheEntry = {
      status: response.status,
      statusText: response.statusText,
      contentType,
      body,
      expiresAt: Date.now() + DEFAULT_TTL_MS,
      savedAt: Date.now(),
    };
    memoryCache.set(key, entry);
    window.sessionStorage.setItem(key, JSON.stringify(entry));
    rememberKey(key);
  } catch {
    // ignore storage failures
  }
}

function responseFromCache(entry: CacheEntry) {
  return new Response(entry.body, {
    status: entry.status,
    statusText: entry.statusText,
    headers: {
      "Content-Type": entry.contentType || "application/json",
      "X-Local-Cache": "HIT",
    },
  });
}

function refreshCacheInBackground(input: FetchArgs[0], init: RequestInit | undefined, key: string) {
  fetch(input, init)
    .then((response) => writeCache(key, response))
    .catch(() => {});
}

export function clearLocalApiCache() {
  memoryCache.clear();
  if (typeof window === "undefined") return;
  const index = readIndex();
  try {
    index.forEach((key) => window.sessionStorage.removeItem(key));
    window.sessionStorage.removeItem(CACHE_INDEX_KEY);
  } catch {
    // ignore storage failures
  }
}

export async function fetchWithLocalCache(
  input: FetchArgs[0],
  init?: FetchArgs[1]
): Promise<Response> {
  const shouldUseCache = shouldCache(input, init);
  const key = shouldUseCache ? cacheKey(input) : "";

  if (shouldUseCache) {
    const cached = readCache(key);
    if (cached) {
      refreshCacheInBackground(input, init, key);
      return responseFromCache(cached);
    }
  } else if (getMethod(init) !== "GET") {
    clearLocalApiCache();
  }

  const response = await fetch(input, init);
  if (shouldUseCache) {
    void writeCache(key, response);
  } else if (getMethod(init) !== "GET" && response.ok) {
    clearLocalApiCache();
  }
  return response;
}

async function tryRefreshUserToken() {
  const response = await fetch("/api/auth/refresh", { method: "POST" });
  if (!response.ok) return false;
  const json = (await response.json().catch(() => null)) as
    | { code: number; message?: string }
    | null;
  return !!json && json.code === 0;
}

export async function fetchWithUserAutoRefresh(
  ...args: FetchArgs
): Promise<Response> {
  const [input, init] = args;
  const first = await fetchWithLocalCache(input, init);
  if (first.status !== 401) return first;

  const refreshed = await tryRefreshUserToken().catch(() => false);
  if (!refreshed) return first;

  clearLocalApiCache();
  return fetchWithLocalCache(input, init);
}
