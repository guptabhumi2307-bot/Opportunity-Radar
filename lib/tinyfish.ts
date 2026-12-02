export class FriendlyApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "FriendlyApiError";
    this.status = status;
  }
}

export interface TinyFishSearchResult {
  position: number;
  title: string;
  snippet: string;
  url: string;
  site_name: string;
  date?: string;
}

export interface TinyFishFetchPage {
  url: string;
  final_url?: string;
  title?: string;
  text: string;
}

export interface TinyFishFetchError {
  url: string;
  error: string;
}

interface CacheEntry {
  page: TinyFishFetchPage;
  expiresAt: number;
}

const FETCH_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const fetchCache = new Map<string, CacheEntry>();

let hasLoggedFirstSearch = false;

/**
 * Simple concurrency limiter ensuring at most `limit` async tasks run in parallel.
 */
export function createLimiter(limit: number) {
  let active = 0;
  const queue: Array<() => void> = [];

  return async function limitFn<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= limit) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active++;
    try {
      return await fn();
    } finally {
      active--;
      const next = queue.shift();
      if (next) next();
    }
  };
}

// Max 4 parallel TinyFish calls across Search and Fetch
const tinyFishLimiter = createLimiter(4);

function getTinyFishApiKey(): string {
  const key = process.env.TINYFISH_API_KEY?.trim();
  if (!key) {
    throw new FriendlyApiError("Your API key looks wrong", 401);
  }
  return key;
}

function mapTinyFishStatusError(status: number): FriendlyApiError {
  if (status === 401 || status === 403) {
    return new FriendlyApiError("Your API key looks wrong", status);
  }
  if (status === 402) {
    return new FriendlyApiError("Daily free limit reached", status);
  }
  if (status === 429) {
    return new FriendlyApiError("Too many requests, wait a minute", status);
  }
  return new FriendlyApiError("Couldn't reach TinyFish", status);
}

async function tinyFishRequest(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const apiKey = getTinyFishApiKey();
  const headers = new Headers(init.headers);
  headers.set("X-API-Key", apiKey);

  const attempt = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        headers,
        signal: controller.signal,
      });
    } catch {
      throw new FriendlyApiError("Couldn't reach TinyFish");
    } finally {
      clearTimeout(timer);
    }
  };

  return tinyFishLimiter(async () => {
    let res = await attempt();
    if (res.status === 429) {
      console.warn("[TinyFish] 429 rate limited, retrying once after 3s...");
      await new Promise((r) => setTimeout(r, 3000));
      res = await attempt();
    }
    if (!res.ok) {
      throw mapTinyFishStatusError(res.status);
    }
    return res;
  });
}

export interface SearchParams {
  query: string;
  location?: string;
  language?: string;
  after_date?: string;
  include_domains?: string[];
  exclude_domains?: string[];
}

export async function searchTinyFish(
  params: SearchParams
): Promise<TinyFishSearchResult[]> {
  const url = new URL("https://api.search.tinyfish.ai");
  url.searchParams.set("query", params.query);
  url.searchParams.set("location", params.location ?? "IN");
  url.searchParams.set("language", params.language ?? "en");
  if (params.after_date) {
    url.searchParams.set("after_date", params.after_date);
  }
  if (params.include_domains && params.include_domains.length > 0) {
    url.searchParams.set("include_domains", params.include_domains.join(","));
  }
  if (params.exclude_domains && params.exclude_domains.length > 0) {
    url.searchParams.set("exclude_domains", params.exclude_domains.join(","));
  }

  const res = await tinyFishRequest(url.toString(), { method: "GET" }, 15_000);
  const data = (await res.json()) as { results?: TinyFishSearchResult[] };

  if (!hasLoggedFirstSearch) {
    hasLoggedFirstSearch = true;
    console.log(
      "[TinyFish Search] Raw response of first call:",
      JSON.stringify(data, null, 2).slice(0, 2500)
    );
  }

  return Array.isArray(data.results) ? data.results : [];
}

export function getCachedPage(url: string): TinyFishFetchPage | null {
  const entry = fetchCache.get(url);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    fetchCache.delete(url);
    return null;
  }
  return entry.page;
}

export function setCachedPage(page: TinyFishFetchPage): void {
  fetchCache.set(page.url, {
    page,
    expiresAt: Date.now() + FETCH_CACHE_TTL_MS,
  });
}

/**
 * Fetches URLs in batches of max 10 using TinyFish Fetch, with 30-min in-memory caching.
 * Never crashes on per-URL errors; returns results and failed URLs separately.
 */
export async function fetchTinyFishUrls(
  urls: string[],
  options?: { bypassCache?: boolean }
): Promise<{
  pages: Map<string, TinyFishFetchPage>;
  errors: Map<string, string>;
}> {
  const pages = new Map<string, TinyFishFetchPage>();
  const errors = new Map<string, string>();
  const toFetch: string[] = [];

  for (const rawUrl of urls) {
    if (!options?.bypassCache) {
      const cached = getCachedPage(rawUrl);
      if (cached) {
        pages.set(rawUrl, cached);
        continue;
      }
    }
    if (!toFetch.includes(rawUrl)) {
      toFetch.push(rawUrl);
    }
  }

  const batches: string[][] = [];
  for (let i = 0; i < toFetch.length; i += 10) {
    batches.push(toFetch.slice(i, i + 10));
  }

  await Promise.all(
    batches.map(async (batch) => {
      try {
        const res = await tinyFishRequest(
          "https://api.fetch.tinyfish.ai",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ urls: batch }),
          },
          150_000
        );

        const data = (await res.json()) as {
          results?: Array<{
            url: string;
            final_url?: string;
            title?: string;
            text?: string;
          }>;
          errors?: TinyFishFetchError[];
        };

        for (const item of data.results ?? []) {
          const page: TinyFishFetchPage = {
            url: item.url,
            final_url: item.final_url,
            title: item.title,
            text: item.text ?? "",
          };
          setCachedPage(page);
          pages.set(item.url, page);
        }

        for (const err of data.errors ?? []) {
          console.warn(`[TinyFish Fetch] Failed URL ${err.url}: ${err.error}`);
          errors.set(err.url, err.error || "Fetch failed");
        }
      } catch (err) {
        if (err instanceof FriendlyApiError && err.status && [401, 402, 403, 429].includes(err.status)) {
          throw err;
        }
        const msg = err instanceof Error ? err.message : "Fetch batch failed";
        console.warn(`[TinyFish Fetch] Batch failed: ${msg}`);
        for (const u of batch) {
          errors.set(u, msg);
        }
      }
    })
  );

  return { pages, errors };
}
