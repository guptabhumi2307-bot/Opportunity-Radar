"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import type { SourceStatusEntry } from "@/lib/types";

export function SourcesPanel({ sources }: { sources: SourceStatusEntry[] }) {
  const [open, setOpen] = useState(false);

  const okCount = sources.filter((s) => s.status === "ok").length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Sources ({sources.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {okCount} readable in this search · click to inspect status per source
          </p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> OK
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Thin (&lt;500 chars)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Failed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" /> Not used
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {sources.map((s) => {
              const dotClass =
                s.status === "ok"
                  ? "bg-emerald-500"
                  : s.status === "thin"
                    ? "bg-amber-500"
                    : s.status === "failed"
                      ? "bg-rose-500"
                      : "bg-slate-300 dark:bg-slate-600";

              return (
                <div
                  key={s.name}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 truncate text-xs font-medium text-slate-800 hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-400"
                      >
                        <span className="truncate">{s.name}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                    </div>
                    <p className="mt-0.5 pl-4 text-[11px] text-slate-500 dark:text-slate-400">
                      {s.category}
                      {s.jsHeavy ? " · JS-heavy" : ""}
                    </p>
                  </div>

                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 shadow-xs dark:bg-slate-800 dark:text-slate-200">
                    {s.opportunitiesCount}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
