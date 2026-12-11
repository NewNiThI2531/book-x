export interface SiteMaintenanceStatus {
  maintenance: boolean;
  runtimeState?: string;
  siteName?: string;
  updatedAt?: string;
}

const CONSOLE_CENTER_ENDPOINT = 'https://dev-console-center.vercel.app/api/public/site-status';
const REQUEST_TIMEOUT_MS = 1500;
const CACHE_TTL_MS = 12_000; // 12 seconds throttle/cache
const STORAGE_CACHE_KEY = 'bookx_site_status_cache_v1';

interface CachedEntry {
  hostname: string;
  checkedAt: number;
  data: SiteMaintenanceStatus;
}

let memoryCache: CachedEntry | null = null;

function readCached(hostname: string): SiteMaintenanceStatus | null {
  const now = Date.now();
  if (
    memoryCache &&
    memoryCache.hostname === hostname &&
    now - memoryCache.checkedAt < CACHE_TTL_MS
  ) {
    return memoryCache.data;
  }

  try {
    const raw = sessionStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedEntry>;
    if (
      parsed &&
      parsed.hostname === hostname &&
      typeof parsed.checkedAt === 'number' &&
      now - parsed.checkedAt < CACHE_TTL_MS &&
      parsed.data &&
      typeof parsed.data.maintenance === 'boolean'
    ) {
      memoryCache = parsed as CachedEntry;
      return parsed.data;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCached(hostname: string, data: SiteMaintenanceStatus): void {
  const entry: CachedEntry = {
    hostname,
    checkedAt: Date.now(),
    data,
  };
  memoryCache = entry;
  try {
    sessionStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage errors
  }
}

/**
 * Checks Console Center for remote maintenance status on the current hostname.
 * - 1500ms timeout
 * - 12s cache/throttle
 * - Strict fail-open on timeout/network/parse errors
 */
export async function checkSiteMaintenance(options?: {
  forceRefresh?: boolean;
}): Promise<SiteMaintenanceStatus> {
  const hostname =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : '';

  if (!hostname) {
    return { maintenance: false };
  }

  if (!options?.forceRefresh) {
    const cached = readCached(hostname);
    if (cached) return cached;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = `${CONSOLE_CENTER_ENDPOINT}?domain=${encodeURIComponent(hostname)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      // Fail-open when Console Center returns an unexpected HTTP error
      const fallback: SiteMaintenanceStatus = { maintenance: false };
      writeCached(hostname, fallback);
      return fallback;
    }

    const json = (await res.json()) as Partial<SiteMaintenanceStatus>;
    const normalized: SiteMaintenanceStatus = {
      maintenance: json?.maintenance === true,
      runtimeState: typeof json?.runtimeState === 'string' ? json.runtimeState : undefined,
      siteName: typeof json?.siteName === 'string' ? json.siteName : undefined,
      updatedAt: typeof json?.updatedAt === 'string' ? json.updatedAt : undefined,
    };

    writeCached(hostname, normalized);
    return normalized;
  } catch {
    // Fail-open on abort/timeout/network failure so BookX remains accessible
    const fallback: SiteMaintenanceStatus = { maintenance: false };
    writeCached(hostname, fallback);
    return fallback;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
