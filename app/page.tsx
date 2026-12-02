"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Moon,
  Radar,
  Search,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  ALL_CATEGORIES,
  TRUSTED_SOURCES,
  type OpportunityCategory,
} from "@/config/sources";
import type {
  OpportunityItem,
  OpportunityType,
  RadarSSEEvent,
  RadarStepId,
  SourceStatusEntry,
  UnderstoodQuery,
} from "@/lib/types";
import {
  OpportunityCard,
  isClosingSoon,
} from "@/components/OpportunityCard";
import {
  ProgressTracker,
  type ReadingPagePill,
} from "@/components/ProgressTracker";
import { SourcesPanel } from "@/components/SourcesPanel";

const EXAMPLES = [
  {
    label: "Paid AI/ML internship, 3rd year B.Tech",
    lookingFor: "Paid AI/ML or data science internship, remote or Bangalore",
    profile:
      "3rd year B.Tech CSE student in Pune. Skills: Python, PyTorch, scikit-learn, SQL. Built 2 NLP projects.",
    categories: ["Internships"] as OpportunityCategory[],
  },
  {
    label: "Hackathons for beginners in web dev",
    lookingFor: "Beginner-friendly web development hackathons, online or hybrid",
    profile:
      "2nd year B.E. IT student in Mumbai. Skills: React, Next.js, TypeScript, Tailwind CSS, Node.js.",
    categories: ["Hackathons"] as OpportunityCategory[],
  },
  {
    label: "Scholarships for engineering students",
    lookingFor: "Scholarships and financial aid for undergraduate engineering students in India",
    profile:
      "1st year B.Tech ECE student in Chennai. CGPA 8.9, interested in merit-cum-means scholarships.",
    categories: ["Scholarships"] as OpportunityCategory[],
  },
];

const INITIAL_SOURCES: SourceStatusEntry[] = TRUSTED_SOURCES.map((s) => ({
  name: s.name,
  url: s.url,
  category: s.category,
  jsHeavy: s.jsHeavy,
  status: "unused",
  opportunitiesCount: 0,
}));

export default function HomePage() {
  const [dark, setDark] = useState(false);
  const [lookingFor, setLookingFor] = useState("");
  const [profile, setProfile] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<
    OpportunityCategory[]
  >([]);

  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [currentStep, setCurrentStep] = useState<RadarStepId>("understand");
  const [statusMessage, setStatusMessage] = useState("");
  const [understood, setUnderstood] = useState<UnderstoodQuery | null>(null);
  const [readingPages, setReadingPages] = useState<ReadingPagePill[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [sources, setSources] = useState<SourceStatusEntry[]>(INITIAL_SOURCES);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Result filters
  const [typeFilter, setTypeFilter] = useState<OpportunityType | "All">("All");
  const [closingSoonOnly, setClosingSoonOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"fit" | "deadline">("fit");

  useEffect(() => {
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)"
    ).matches;
    setDark(prefersDark);
    document.documentElement.classList.toggle("dark", prefersDark);
  }, []);

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  };

  const toggleCategory = (cat: OpportunityCategory | "All") => {
    if (cat === "All") {
      setSelectedCategories([]);
      return;
    }
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const fillExample = (ex: (typeof EXAMPLES)[number]) => {
    setLookingFor(ex.lookingFor);
    setProfile(ex.profile);
    setSelectedCategories(ex.categories);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookingFor.trim() || loading) return;

    setLoading(true);
    setHasSearched(true);
    setErrorMessage(null);
    setCurrentStep("understand");
    setStatusMessage("Connecting to Opportunity Radar...");
    setUnderstood(null);
    setReadingPages([]);
    setOpportunities([]);
    setSources(INITIAL_SOURCES);
    setTypeFilter("All");
    setClosingSoonOnly(false);

    try {
      const res = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookingFor,
          profile,
          categories: selectedCategories,
        }),
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || "Couldn't reach Opportunity Radar");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const line = rawEvent
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const event = JSON.parse(line.slice(6)) as RadarSSEEvent;
          if (event.type === "step") {
            setCurrentStep(event.step);
            setStatusMessage(event.message);
          } else if (event.type === "understood") {
            setUnderstood(event.data);
          } else if (event.type === "reading") {
            setReadingPages(
              event.pages.map((p) => ({ ...p, status: "reading" }))
            );
          } else if (event.type === "page_done") {
            setReadingPages((prev) =>
              prev.map((p) =>
                p.url === event.url ? { ...p, status: event.status } : p
              )
            );
          } else if (event.type === "result") {
            setOpportunities(event.opportunities);
            setSources(event.sources);
          } else if (event.type === "error") {
            setErrorMessage(event.message);
          }
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  };

  const filteredOpportunities = useMemo(() => {
    let list = opportunities;
    if (typeFilter !== "All") {
      list = list.filter((o) => o.type === typeFilter);
    }
    if (closingSoonOnly) {
      list = list.filter((o) => isClosingSoon(o.deadline_iso));
    }
    return [...list].sort((a, b) => {
      if (sortBy === "deadline") {
        if (a.deadline_iso && b.deadline_iso) {
          return a.deadline_iso.localeCompare(b.deadline_iso);
        }
        if (a.deadline_iso) return -1;
        if (b.deadline_iso) return 1;
        return b.fit_score - a.fit_score;
      }
      return b.fit_score - a.fit_score;
    });
  }, [opportunities, typeFilter, closingSoonOnly, sortBy]);

  const availableTypes = useMemo(() => {
    const set = new Set<OpportunityType>();
    opportunities.forEach((o) => set.add(o.type));
    return Array.from(set);
  }, [opportunities]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Radar className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Opportunity Radar
            </span>
          </div>

          <button
            type="button"
            onClick={toggleDark}
            aria-label="Toggle dark mode"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero */}
        <section className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            Opportunity Radar
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600 sm:text-base dark:text-slate-400">
            Live opportunities from 20 trusted sources, matched to you
          </p>
        </section>

        {/* Search Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="looking-for"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  What are you looking for?
                </label>
                <input
                  id="looking-for"
                  type="text"
                  required
                  value={lookingFor}
                  onChange={(e) => setLookingFor(e.target.value)}
                  placeholder="e.g. paid ML internship, remote, or AI hackathons"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="about-you"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  About you
                </label>
                <textarea
                  id="about-you"
                  rows={2}
                  value={profile}
                  onChange={(e) => setProfile(e.target.value)}
                  placeholder="Course, year, college/city, skills, interests (e.g. 3rd year B.Tech CSE, Bangalore, Python, React)"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Category Chips */}
            <div>
              <span className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Categories
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => toggleCategory("All")}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    selectedCategories.length === 0
                      ? "border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  All
                </button>
                {ALL_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Example Buttons + Submit */}
            <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  Try:
                </span>
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => fillExample(ex)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/40"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={loading || !lookingFor.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
              >
                <Search className="h-4 w-4" />
                {loading ? "Scanning live web..." : "Find opportunities"}
              </button>
            </div>
          </form>
        </section>

        {/* Friendly Error */}
        {errorMessage && (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Live Progress Tracker */}
        {(loading || (hasSearched && statusMessage)) && (
          <ProgressTracker
            currentStep={currentStep}
            statusMessage={statusMessage}
            understood={understood}
            readingPages={readingPages}
          />
        )}

        {/* Results */}
        {hasSearched && !loading && !errorMessage && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTypeFilter("All")}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    typeFilter === "All"
                      ? "border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500"
                      : "border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  All ({opportunities.length})
                </button>
                {availableTypes.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium ${
                      typeFilter === t
                        ? "border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500"
                        : "border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={closingSoonOnly}
                    onChange={(e) => setClosingSoonOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Closing soon (7d)
                </label>

                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as "fit" | "deadline")
                  }
                  aria-label="Sort results"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                >
                  <option value="fit">Sort: Best match</option>
                  <option value="deadline">Sort: Deadline</option>
                </select>
              </div>
            </div>

            {filteredOpportunities.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
                  No currently open opportunities matched your filters
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Try broadening your keywords, selecting &ldquo;All&rdquo; categories, or turning off the Closing soon filter.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredOpportunities.map((item, idx) => (
                  <OpportunityCard key={`${item.link}-${idx}`} item={item} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Collapsible Sources Panel */}
        <SourcesPanel sources={sources} />
      </main>
    </div>
  );
}
