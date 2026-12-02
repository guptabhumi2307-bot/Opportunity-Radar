"use client";

import { Check, Loader2 } from "lucide-react";
import type { RadarStepId, UnderstoodQuery } from "@/lib/types";

const STEPS: { id: RadarStepId; label: string }[] = [
  { id: "understand", label: "Understanding you" },
  { id: "search", label: "Searching trusted sites" },
  { id: "fetch", label: "Reading pages" },
  { id: "match", label: "Matching" },
  { id: "done", label: "Done" },
];

export interface ReadingPagePill {
  url: string;
  label: string;
  status: "reading" | "ok" | "thin" | "failed";
}

interface ProgressTrackerProps {
  currentStep: RadarStepId;
  statusMessage: string;
  understood: UnderstoodQuery | null;
  readingPages: ReadingPagePill[];
}

export function ProgressTracker({
  currentStep,
  statusMessage,
  understood,
  readingPages,
}: ProgressTrackerProps) {
  const currentIdx = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
          {statusMessage}
        </span>
      </div>

      <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {STEPS.map((step, idx) => {
          const isCompleted =
            currentStep === "done" ? true : idx < currentIdx;
          const isActive =
            currentStep !== "done" && idx === currentIdx;

          return (
            <li
              key={step.id}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                isCompleted
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : isActive
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                    : "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-500"
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" />
                ) : isActive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-current opacity-40" />
                )}
              </span>
              <span className="truncate">{step.label}</span>
            </li>
          );
        })}
      </ol>

      {understood && understood.keywords.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Extracted keywords
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {understood.keywords.map((kw) => (
              <span
                key={kw}
                className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                {kw}
              </span>
            ))}
          </div>
        </div>
      )}

      {readingPages.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Pages being read ({readingPages.length})
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {readingPages.map((p) => {
              const dotClass =
                p.status === "ok"
                  ? "bg-emerald-500"
                  : p.status === "thin"
                    ? "bg-amber-500"
                    : p.status === "failed"
                      ? "bg-rose-500"
                      : "bg-indigo-500 animate-pulse";

              return (
                <span
                  key={p.url}
                  title={p.url}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300"
                >
                  <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                  <span className="max-w-[160px] truncate">{p.label}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
