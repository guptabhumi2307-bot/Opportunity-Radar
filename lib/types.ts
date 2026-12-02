import type { OpportunityCategory } from "@/config/sources";

export type OpportunityType =
  | "Internship"
  | "Hackathon"
  | "Competition"
  | "Scholarship"
  | "Fellowship"
  | "Open Source";

export type OpportunityMode =
  | "Online"
  | "In-person"
  | "Hybrid"
  | "Remote"
  | "Unknown";

export interface UnderstoodQuery {
  categories: OpportunityCategory[];
  keywords: string[];
  skills: string[];
  level: string;
  location_preference: string;
  search_queries: string[];
}

export interface TriagedUrl {
  url: string;
  reason: string;
}

export interface OpportunityItem {
  title: string;
  organization: string;
  type: OpportunityType;
  mode: OpportunityMode;
  location: string;
  deadline_text: string;
  deadline_iso: string | null;
  eligibility: string;
  stipend_or_prize: string | null;
  link: string;
  evidence: string;
  keyword_matches: string[];
  fit_score: number;
  why_it_fits: string;
  source_name: string;
}

export type SourceStatus = "ok" | "thin" | "failed" | "unused";

export interface SourceStatusEntry {
  name: string;
  url: string;
  category: OpportunityCategory;
  jsHeavy: boolean;
  status: SourceStatus;
  opportunitiesCount: number;
  chars?: number;
}

export type RadarStepId =
  | "understand"
  | "search"
  | "fetch"
  | "match"
  | "done";

export type RadarSSEEvent =
  | { type: "step"; step: RadarStepId; message: string }
  | { type: "understood"; data: UnderstoodQuery }
  | { type: "reading"; pages: { url: string; label: string }[] }
  | { type: "page_done"; url: string; status: "ok" | "thin" | "failed"; chars: number }
  | {
      type: "result";
      opportunities: OpportunityItem[];
      sources: SourceStatusEntry[];
      stats: {
        totalExtracted: number;
        droppedExpired: number;
        finalCount: number;
      };
    }
  | { type: "error"; message: string };
