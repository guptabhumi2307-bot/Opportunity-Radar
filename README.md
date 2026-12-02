# Opportunity Radar

**Opportunity Radar** helps Indian college students discover **currently open** internships, hackathons, competitions, scholarships, fellowships, and open-source programs matched to their profile using live web data.

It combines **TinyFish** (live web search and page extraction across 20 trusted sources) with **Gemini** (query understanding, search triage, and structured opportunity extraction with strict deadline validation) and streams real-time progress to the UI via Server-Sent Events (SSE).

## Features

- **Live Multi-Source Search**: Queries 20 curated platforms (Internshala, Devfolio, Hack2skill, Unstop, Kaggle, Buddy4Study, NSP, GSoC, Outreachy, and more) plus filtered open-web results.
- **AI Profile Matching**: Understands your course, year, skills, and location preference, extracts search keywords, triages live links, and scores each opportunity (`1–10`) with a personalized `why_it_fits` explanation.
- **Strict Deadline Validation**: Drops expired opportunities automatically based on today's date and highlights opportunities closing within 7 days.
- **Real-Time SSE Progress**: Streams live step updates, extracted keyword chips, and per-page fetch status pills to the UI.
- **Filters & Dark Mode**: Filter by category, toggle "Closing soon", sort by best match or deadline, inspect all 20 source statuses, and switch between light and dark themes.

## Tech Stack

- **Framework**: Next.js (App Router) + TypeScript + Tailwind CSS
- **Web Search & Fetch**: TinyFish Search & Fetch APIs (with rate limiting, 429 retry, and 30-minute in-memory page cache)
- **AI**: Google Gen AI SDK (`@google/genai`) with structured JSON output

## Setup (4 Steps)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Add your API keys to `.env.local`**
   Copy `.env.example` to `.env.local` (if not already present) and fill in:
   ```env
   TINYFISH_API_KEY=your_tinyfish_api_key_here
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3-flash-preview
   ```
   All TinyFish and Gemini requests run exclusively in server-side API routes; keys are never exposed to the browser.

3. **Test the 20 trusted sources**
   ```bash
   npm run test:sources
   ```
   This fetches all 20 source URLs with TinyFish Fetch and prints a table showing `name`, `status` (`ok`, `thin`, or `failed`), `chars`, and the first 120 characters of extracted text.

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Customizing Sources

All 20 trusted sources live in [`config/sources.ts`](config/sources.ts). Each entry has:
```ts
{
  name: "Devfolio",
  url: "https://devfolio.co/hackathons",
  domain: "devfolio.co",
  category: "Hackathons",
  jsHeavy: false,
}
```
To add or remove a source, edit the `TRUSTED_SOURCES` array in `config/sources.ts`.

> **Note on `jsHeavy` sources:** Sources marked `jsHeavy: true` (such as Hack2skill, DoraHacks, Unstop, Kaggle, and Buddy4Study) render much of their listing data client-side and may return thin text (`< 500` chars) with TinyFish Fetch. They are candidates for the **TinyFish Agent API** in a future version.
