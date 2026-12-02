import { GoogleGenAI } from "@google/genai";
import {
  ALL_CATEGORIES,
  type OpportunityCategory,
} from "@/config/sources";
import type {
  OpportunityItem,
  OpportunityMode,
  OpportunityType,
  TriagedUrl,
  UnderstoodQuery,
} from "@/lib/types";
import { FriendlyApiError, type TinyFishSearchResult } from "@/lib/tinyfish";

function getGeminiClient(): { ai: GoogleGenAI; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new FriendlyApiError("Your API key looks wrong", 401);
  }
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3-flash-preview";
  return { ai: new GoogleGenAI({ apiKey }), model };
}

function mapGeminiError(err: unknown): FriendlyApiError {
  if (err instanceof FriendlyApiError) return err;
  console.error("[Gemini Raw Error]", err);
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|unauthorized|permission/i.test(msg)
  ) {
    return new FriendlyApiError("Your API key looks wrong", 401);
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return new FriendlyApiError("Too many requests, wait a minute", 429);
  }
  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    return new FriendlyApiError(
      "Gemini AI is temporarily busy, please try again in a moment",
      503
    );
  }
  return new FriendlyApiError("Couldn't reach Gemini AI service");
}

async function generateJson<T>(prompt: string): Promise<T> {
  const { ai, model } = getGeminiClient();
  const candidates = Array.from(
    new Set([
      model,
      "gemini-3-flash-preview",
      "gemini-flash-latest",
      "gemini-3.8-flash",
    ])
  );

  const callModel = async (targetModel: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35_000);
    try {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingBudget: 0 },
          abortSignal: controller.signal,
        },
      });
      const text = response.text?.trim() ?? "";
      if (!text) {
        throw new Error("Empty JSON response from Gemini");
      }
      return JSON.parse(text) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  let lastErr: unknown;
  for (const targetModel of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await callModel(targetModel);
      } catch (err) {
        lastErr = err;
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? Number((err as { status?: unknown }).status)
            : undefined;
        const msg = err instanceof Error ? err.message : String(err);

        // Auth error: fail immediately
        if (status === 401 || status === 403) {
          throw mapGeminiError(err);
        }

        // Rate limit: wait 4s and retry once on same model, then try fallback
        if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
          if (attempt === 0) {
            console.warn(`[Gemini] ${targetModel} 429 rate limited, waiting 4s...`);
            await new Promise((r) => setTimeout(r, 4000));
            continue;
          }
          break;
        }

        // Model unavailable / 404 / transient fetch or timeout error: move to next fallback
        if (
          status === 503 ||
          status === 404 ||
          /fetch failed|UNAVAILABLE|abort|timeout/i.test(msg)
        ) {
          console.warn(
            `[Gemini] ${targetModel} failed (${status ?? msg}), trying next fallback...`
          );
          await new Promise((r) => setTimeout(r, 1000));
          break;
        }

        if (err instanceof SyntaxError) {
          throw new Error(`Invalid JSON from Gemini: ${err.message}`);
        }
        throw mapGeminiError(err);
      }
    }
  }

  throw mapGeminiError(lastErr);
}

export async function understandUser(
  lookingFor: string,
  profile: string,
  selectedCategories: OpportunityCategory[],
  todayIso: string
): Promise<UnderstoodQuery> {
  const categoryInstruction =
    selectedCategories.length > 0
      ? `The user selected these categories: ${selectedCategories.join(", ")}. Choose categories from that list.`
      : `Choose relevant categories from: ${ALL_CATEGORIES.join(", ")}.`;

  const prompt = `You are helping an Indian college student find currently open opportunities.
Today's date is ${todayIso}.

Student's request ("What are you looking for?"):
${lookingFor}

Student's profile:
${profile || "Not provided"}

${categoryInstruction}

Return a JSON object with this exact shape:
{
  "categories": ["...from the 6 categories: Internships, Hackathons, Competitions, Scholarships, Fellowships, Open Source..."],
  "keywords": ["5-8 specific keywords, e.g. machine learning, NLP, Python, stipend"],
  "skills": ["extracted technical or domain skills"],
  "level": "1st year | 2nd year | 3rd year | final year | graduate",
  "location_preference": "remote | <city> | any",
  "search_queries": ["5 short, specific search queries combining keywords with opportunity words like 'internship apply', 'hackathon registration open', 'scholarship 2026-27 last date', 'fellowship 2027 apply'"]
}`;

  const parsed = await generateJson<Partial<UnderstoodQuery>>(prompt);

  const validCats = (parsed.categories ?? []).filter((c): c is OpportunityCategory =>
    ALL_CATEGORIES.includes(c as OpportunityCategory)
  );
  const categories =
    selectedCategories.length > 0
      ? selectedCategories
      : validCats.length > 0
        ? validCats
        : ALL_CATEGORIES;

  return {
    categories,
    keywords: (parsed.keywords ?? []).slice(0, 8),
    skills: parsed.skills ?? [],
    level: parsed.level || "3rd year",
    location_preference: parsed.location_preference || "any",
    search_queries: (parsed.search_queries ?? []).slice(0, 5),
  };
}

export async function triageSearchResults(
  results: TinyFishSearchResult[],
  keywords: string[],
  todayIso: string
): Promise<TriagedUrl[]> {
  if (results.length === 0) return [];

  const compact = results.map((r, i) => ({
    index: i,
    title: r.title,
    snippet: r.snippet,
    url: r.url,
    date: r.date ?? null,
  }));

  const prompt = `Today's date is ${todayIso}.
Target keywords: ${keywords.join(", ")}

Review these web search results and pick up to 8 most promising URLs that look like a SPECIFIC opportunity page (an individual internship, hackathon, competition, scholarship, fellowship, or open-source program) or a LIVE listing page.
Reject listicles ("top 10", "best", "how to", "tips"), news recaps, winners/results pages, and anything clearly past its date.

Search results:
${JSON.stringify(compact, null, 2)}

Return a JSON array of up to 8 items:
[
  { "url": "exact url from above", "reason": "short reason why this looks like a live/specific opportunity" }
]`;

  try {
    const parsed = await generateJson<TriagedUrl[]>(prompt);
    if (!Array.isArray(parsed)) return [];
    const allowedUrls = new Set(results.map((r) => r.url));
    return parsed
      .filter((item) => item && typeof item.url === "string" && allowedUrls.has(item.url))
      .slice(0, 8);
  } catch (err) {
    if (err instanceof FriendlyApiError) throw err;
    console.warn("[Gemini Triage] Failed, returning empty list:", err);
    return [];
  }
}

const VALID_TYPES: OpportunityType[] = [
  "Internship",
  "Hackathon",
  "Competition",
  "Scholarship",
  "Fellowship",
  "Open Source",
];

const VALID_MODES: OpportunityMode[] = [
  "Online",
  "In-person",
  "Hybrid",
  "Remote",
  "Unknown",
];

interface RawExtractedItem {
  title?: string;
  organization?: string;
  type?: string;
  mode?: string;
  location?: string;
  deadline_text?: string;
  deadline_iso?: string | null;
  eligibility?: string;
  stipend_or_prize?: string | null;
  link?: string;
  evidence?: string;
  keyword_matches?: string[];
  fit_score?: number;
  why_it_fits?: string;
}

export async function extractOpportunities(params: {
  pageText: string;
  pageUrl: string;
  sourceName: string;
  todayIso: string;
  keywords: string[];
  profile: string;
}): Promise<OpportunityItem[]> {
  const snippet = params.pageText.slice(0, 20000);
  const prompt = `Today's date is ${params.todayIso}.
Source name: ${params.sourceName}
Page URL: ${params.pageUrl}
User keywords: ${params.keywords.join(", ")}
Student profile: ${params.profile || "Indian college student"}

Extract ONLY real, specific opportunities that are currently open or upcoming as of today (${params.todayIso}). Ignore ads, navigation, and expired items. If the page only shows past dates or the program is between cycles, return an empty array. NEVER invent or guess deadlines.

Return a JSON array, max 10 items:
[{
  "title": "...",
  "organization": "...",
  "type": "Internship|Hackathon|Competition|Scholarship|Fellowship|Open Source",
  "mode": "Online|In-person|Hybrid|Remote|Unknown",
  "location": "...",
  "deadline_text": "...",
  "deadline_iso": "YYYY-MM-DD or null",
  "eligibility": "one line",
  "stipend_or_prize": "... or null",
  "link": "the specific opportunity URL if present in the page, otherwise the page URL",
  "evidence": "short quote from the page showing the deadline or open status",
  "keyword_matches": ["which user keywords it matches"],
  "fit_score": 1-10,
  "why_it_fits": "one sentence written directly to the student"
}]

Page text:
${snippet}`;

  const parsed = await generateJson<RawExtractedItem[]>(prompt);
  if (!Array.isArray(parsed)) return [];

  return parsed
    .slice(0, 10)
    .filter((item) => item && typeof item.title === "string" && item.title.trim().length > 0)
    .map((item) => {
      const type = VALID_TYPES.includes(item.type as OpportunityType)
        ? (item.type as OpportunityType)
        : "Competition";
      const mode = VALID_MODES.includes(item.mode as OpportunityMode)
        ? (item.mode as OpportunityMode)
        : "Unknown";
      const rawScore = Number(item.fit_score);
      const fit_score = Number.isFinite(rawScore)
        ? Math.min(10, Math.max(1, Math.round(rawScore)))
        : 5;

      const deadline_iso =
        typeof item.deadline_iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.deadline_iso)
          ? item.deadline_iso
          : null;

      let link = params.pageUrl;
      if (typeof item.link === "string" && /^https?:\/\//i.test(item.link.trim())) {
        link = item.link.trim();
      }

      return {
        title: item.title!.trim(),
        organization: (item.organization || params.sourceName).trim(),
        type,
        mode,
        location: (item.location || "India / Online").trim(),
        deadline_text: deadline_iso
          ? (item.deadline_text || deadline_iso).trim()
          : item.deadline_text?.trim() || "Deadline not listed - check link",
        deadline_iso,
        eligibility: (item.eligibility || "Check opportunity page for eligibility").trim(),
        stipend_or_prize: item.stipend_or_prize ? String(item.stipend_or_prize).trim() : null,
        link,
        evidence: (item.evidence || "").trim(),
        keyword_matches: Array.isArray(item.keyword_matches)
          ? item.keyword_matches.map((k) => String(k))
          : [],
        fit_score,
        why_it_fits: (item.why_it_fits || "Matches your profile and search criteria.").trim(),
        source_name: params.sourceName,
      };
    });
}
