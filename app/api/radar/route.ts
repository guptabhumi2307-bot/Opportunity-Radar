import { NextRequest } from "next/server";
import {
  ALL_CATEGORIES,
  TRUSTED_SOURCES,
  type OpportunityCategory,
  type TrustedSource,
} from "@/config/sources";
import {
  extractOpportunities,
  triageSearchResults,
  understandUser,
} from "@/lib/gemini";
import {
  createLimiter,
  fetchTinyFishUrls,
  FriendlyApiError,
  searchTinyFish,
  type TinyFishSearchResult,
} from "@/lib/tinyfish";
import type {
  OpportunityItem,
  RadarSSEEvent,
  SourceStatus,
  SourceStatusEntry,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const OPEN_WEB_EXCLUDE_DOMAINS = [
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "youtube.com",
  "reddit.com",
  "pinterest.com",
  "quora.com",
  "medium.com",
];

function formatDateIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function getDaysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return formatDateIso(d);
}

function slugifyKeyword(keyword: string): string {
  return keyword
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function findMatchingSource(
  url: string,
  sources: TrustedSource[]
): TrustedSource | undefined {
  const exact = sources.find((s) => s.url === url);
  if (exact) return exact;
  const host = getHostname(url);
  if (!host) return undefined;
  return sources.find(
    (s) => host === s.domain || host.endsWith(`.${s.domain}`)
  );
}

function dedupeSearchResults(
  results: TinyFishSearchResult[],
  maxPerDomain = 3
): TinyFishSearchResult[] {
  const seenUrls = new Set<string>();
  const domainCounts = new Map<string, number>();
  const out: TinyFishSearchResult[] = [];

  for (const r of results) {
    if (!r.url || seenUrls.has(r.url)) continue;
    const host = getHostname(r.url) || r.site_name || "unknown";
    const count = domainCounts.get(host) ?? 0;
    if (count >= maxPerDomain) continue;
    seenUrls.add(r.url);
    domainCounts.set(host, count + 1);
    out.push(r);
  }
  return out;
}

function infoRichness(item: OpportunityItem): number {
  let score = 0;
  if (item.deadline_iso) score += 3;
  if (item.stipend_or_prize) score += 2;
  if (item.evidence) score += 1;
  if (item.keyword_matches.length > 0) score += 1;
  score += item.fit_score * 0.1;
  return score;
}

function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function POST(req: NextRequest) {
  let body: {
    lookingFor?: string;
    profile?: string;
    categories?: string[];
  };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const lookingFor = (body.lookingFor ?? "").trim();
  const profile = (body.profile ?? "").trim();
  const rawCategories = Array.isArray(body.categories) ? body.categories : [];
  const selectedCategories = rawCategories.filter((c): c is OpportunityCategory =>
    ALL_CATEGORIES.includes(c as OpportunityCategory)
  );

  if (!lookingFor) {
    return new Response(
      JSON.stringify({ error: "Please tell us what you are looking for." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: RadarSSEEvent) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
        );
      };

      try {
        const todayIso = formatDateIso(new Date());
        const afterDate = getDaysAgoIso(60);

        // STEP 1 - UNDERSTAND
        send({
          type: "step",
          step: "understand",
          message: "Understanding your goals and profile...",
        });

        const understood = await understandUser(
          lookingFor,
          profile,
          selectedCategories,
          todayIso
        );
        console.log("[Radar Step 1 - Understand]", {
          categories: understood.categories,
          keywords: understood.keywords,
          queries: understood.search_queries,
        });
        send({ type: "understood", data: understood });

        // STEP 2 - GATHER (A and B in parallel)
        send({
          type: "step",
          step: "search",
          message: "Searching trusted sites and open web...",
        });

        const activeSources = TRUSTED_SOURCES.filter((s) =>
          understood.categories.includes(s.category)
        );
        const includeDomains = activeSources.map((s) => s.domain);

        const searchQueries =
          understood.search_queries.length > 0
            ? understood.search_queries
            : [`${lookingFor} India apply`];

        const searchPromises: Promise<TinyFishSearchResult[]>[] = [
          ...searchQueries.map((q) =>
            searchTinyFish({
              query: q,
              location: "IN",
              language: "en",
              after_date: afterDate,
              include_domains: includeDomains,
            })
          ),
          searchTinyFish({
            query: searchQueries[0],
            location: "IN",
            language: "en",
            after_date: afterDate,
            exclude_domains: OPEN_WEB_EXCLUDE_DOMAINS,
          }),
        ];

        // B) Source listing pages + Internshala keyword URLs
        const listingUrls = activeSources.map((s) => s.url);
        const internshalaSlugUrls: string[] = [];
        if (understood.categories.includes("Internships")) {
          for (const kw of understood.keywords.slice(0, 2)) {
            const slug = slugifyKeyword(kw);
            if (slug) {
              internshalaSlugUrls.push(
                `https://internshala.com/internships/${slug}-internship/`
              );
            }
          }
        }

        const searchBatches = await Promise.all(searchPromises);
        const mergedSearch = dedupeSearchResults(searchBatches.flat(), 3);
        console.log(
          `[Radar Step 2 - Gather] Found ${mergedSearch.length} deduped search results across ${searchQueries.length + 1} queries.`
        );

        // STEP 3 - TRIAGE SEARCH RESULTS
        const triaged = await triageSearchResults(
          mergedSearch,
          understood.keywords,
          todayIso
        );
        console.log(
          `[Radar Step 3 - Triage] Selected ${triaged.length} URLs:`,
          triaged
        );

        // Combine listing URLs + Internshala keyword URLs + triaged URLs (deduped)
        const triagedUrls = triaged.map((t) => t.url);
        const allUrlsToFetch = Array.from(
          new Set([...listingUrls, ...internshalaSlugUrls, ...triagedUrls])
        );

        const readingList = allUrlsToFetch.map((u) => {
          const src = findMatchingSource(u, TRUSTED_SOURCES);
          return {
            url: u,
            label: src ? src.name : getHostname(u) || u,
          };
        });

        send({
          type: "step",
          step: "fetch",
          message: `Reading ${allUrlsToFetch.length} live pages...`,
        });
        send({ type: "reading", pages: readingList });

        // STEP 4 - FETCH
        const { pages, errors } = await fetchTinyFishUrls(allUrlsToFetch);

        const sourceStatusMap = new Map<
          string,
          { status: SourceStatus; chars: number; count: number }
        >();
        for (const s of TRUSTED_SOURCES) {
          sourceStatusMap.set(s.name, {
            status: activeSources.some((a) => a.name === s.name)
              ? "failed"
              : "unused",
            chars: 0,
            count: 0,
          });
        }

        const extractTargets: Array<{
          url: string;
          text: string;
          sourceName: string;
        }> = [];

        for (const url of allUrlsToFetch) {
          const isInternshalaSlug = internshalaSlugUrls.includes(url);
          const page = pages.get(url);
          const err = errors.get(url);
          const chars = page?.text.length ?? 0;

          let pageStatus: "ok" | "thin" | "failed" = "failed";
          if (page && !err) {
            pageStatus = chars >= 500 ? "ok" : "thin";
          }

          console.log(
            `[Radar Step 4 - Fetch] ${url} -> ${pageStatus} (${chars} chars)`
          );
          send({ type: "page_done", url, status: pageStatus, chars });

          const matchedSource = findMatchingSource(url, activeSources);
          if (matchedSource && !isInternshalaSlug) {
            const entry = sourceStatusMap.get(matchedSource.name);
            if (entry) {
              // Keep best status if multiple URLs map to same source
              if (
                pageStatus === "ok" ||
                (pageStatus === "thin" && entry.status === "failed")
              ) {
                entry.status = pageStatus;
              }
              entry.chars = Math.max(entry.chars, chars);
            }
          }

          if (pageStatus === "ok" && page) {
            const sourceName =
              matchedSource?.name ?? (getHostname(url) || "Web Search");
            extractTargets.push({
              url,
              text: page.text,
              sourceName,
            });
          }
        }

        // STEP 5 - EXTRACT AND MATCH (parallel, max 4 at a time)
        send({
          type: "step",
          step: "match",
          message: `Matching opportunities from ${extractTargets.length} readable pages...`,
        });

        const geminiLimiter = createLimiter(2);
        const extractedPerPage = await Promise.all(
          extractTargets.map((target) =>
            geminiLimiter(async () => {
              try {
                const items = await extractOpportunities({
                  pageText: target.text,
                  pageUrl: target.url,
                  sourceName: target.sourceName,
                  todayIso,
                  keywords: understood.keywords,
                  profile,
                });
                console.log(
                  `[Radar Step 5 - Extract] ${target.url} (${target.sourceName}) -> ${items.length} items`
                );
                return items;
              } catch (err) {
                if (
                  err instanceof FriendlyApiError &&
                  err.status &&
                  [401, 402, 403, 429].includes(err.status)
                ) {
                  throw err;
                }
                console.warn(
                  `[Radar Step 5 - Extract] Failed on ${target.url}:`,
                  err
                );
                return [] as OpportunityItem[];
              }
            })
          )
        );

        const allExtracted = extractedPerPage.flat();

        // STEP 6 - VALIDATE AND RANK (in code)
        let droppedExpired = 0;
        const validItems: OpportunityItem[] = [];

        for (const item of allExtracted) {
          if (item.deadline_iso && item.deadline_iso < todayIso) {
            droppedExpired++;
            continue;
          }
          if (!item.deadline_iso) {
            item.deadline_text = "Deadline not listed - check link";
          }
          validItems.push(item);
        }

        console.log(
          `[Radar Step 6 - Validate] Extracted ${allExtracted.length}, dropped ${droppedExpired} expired, kept ${validItems.length}.`
        );

        // Dedupe by normalized title + organization
        const dedupedMap = new Map<string, OpportunityItem>();
        for (const item of validItems) {
          const key = `${normalizeKey(item.title)}::${normalizeKey(item.organization)}`;
          const existing = dedupedMap.get(key);
          if (!existing || infoRichness(item) > infoRichness(existing)) {
            dedupedMap.set(key, item);
          }
        }

        // Sort by fit_score desc, then nearest deadline
        const ranked = Array.from(dedupedMap.values())
          .sort((a, b) => {
            if (b.fit_score !== a.fit_score) {
              return b.fit_score - a.fit_score;
            }
            if (a.deadline_iso && b.deadline_iso) {
              return a.deadline_iso.localeCompare(b.deadline_iso);
            }
            if (a.deadline_iso) return -1;
            if (b.deadline_iso) return 1;
            return 0;
          })
          .slice(0, 30);

        for (const item of ranked) {
          const entry = sourceStatusMap.get(item.source_name);
          if (entry) {
            entry.count++;
          }
        }

        const sources: SourceStatusEntry[] = TRUSTED_SOURCES.map((s) => {
          const entry = sourceStatusMap.get(s.name)!;
          return {
            name: s.name,
            url: s.url,
            category: s.category,
            jsHeavy: s.jsHeavy,
            status: entry.status,
            opportunitiesCount: entry.count,
            chars: entry.chars,
          };
        });

        send({
          type: "step",
          step: "done",
          message: `Found ${ranked.length} open opportunities.`,
        });
        send({
          type: "result",
          opportunities: ranked,
          sources,
          stats: {
            totalExtracted: allExtracted.length,
            droppedExpired,
            finalCount: ranked.length,
          },
        });
      } catch (err) {
        console.error("[Radar Error]", err);
        const message =
          err instanceof FriendlyApiError
            ? err.message
            : "Couldn't reach TinyFish";
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
