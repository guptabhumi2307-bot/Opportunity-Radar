"use client";

import { Calendar, ExternalLink, MapPin, Award, Users } from "lucide-react";
import type { OpportunityItem, OpportunityType } from "@/lib/types";

const TYPE_BADGE_STYLES: Record<OpportunityType, string> = {
  Internship:
    "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900",
  Hackathon:
    "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-900",
  Competition:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900",
  Scholarship:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900",
  Fellowship:
    "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900",
  "Open Source":
    "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-900",
};

export function isClosingSoon(deadlineIso: string | null): boolean {
  if (!deadlineIso) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const deadline = new Date(`${deadlineIso}T00:00:00`);
  const diffDays = (deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 7;
}

export function OpportunityCard({ item }: { item: OpportunityItem }) {
  const closingSoon = isClosingSoon(item.deadline_iso);

  const scoreRing =
    item.fit_score >= 8
      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
      : item.fit_score >= 5
        ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
        : "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${TYPE_BADGE_STYLES[item.type]}`}
            >
              {item.type}
            </span>
            <h3 className="mt-2 text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {item.title}
            </h3>
            <p className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-400">
              {item.organization}
            </p>
          </div>

          <div
            title={`Fit score: ${item.fit_score}/10`}
            className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-full border-2 text-center ${scoreRing}`}
          >
            <span className="text-sm font-bold leading-none">
              {item.fit_score}
            </span>
            <span className="text-[9px] uppercase opacity-75">fit</span>
          </div>
        </div>

        <div className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>
              {item.mode}
              {item.location ? ` · ${item.location}` : ""}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Calendar
              className={`h-3.5 w-3.5 shrink-0 ${
                closingSoon ? "text-rose-500" : "text-slate-400"
              }`}
            />
            {item.deadline_iso ? (
              <span
                className={
                  closingSoon
                    ? "font-semibold text-rose-600 dark:text-rose-400"
                    : ""
                }
              >
                {item.deadline_text}
                {closingSoon ? " (Closing soon)" : ""}
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">
                Deadline not listed - check link
              </span>
            )}
          </div>

          {item.stipend_or_prize && (
            <div className="flex items-center gap-2">
              <Award className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {item.stipend_or_prize}
              </span>
            </div>
          )}

          <div className="flex items-start gap-2">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{item.eligibility}</span>
          </div>
        </div>

        {item.why_it_fits && (
          <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs italic leading-relaxed text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
            {item.why_it_fits}
          </p>
        )}

        {item.keyword_matches.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.keyword_matches.slice(0, 5).map((kw) => (
              <span
                key={kw}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          via {item.source_name}
        </span>
        <a
          href={item.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
        >
          Apply / View
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </article>
  );
}
