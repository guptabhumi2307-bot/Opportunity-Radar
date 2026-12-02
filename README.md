# Opportunity Radar

**Opportunity Radar** helps Indian college students discover **currently open** internships, hackathons, competitions, scholarships, fellowships, and open-source programs matched to their profile using live web data.

It combines **TinyFish** (live web search and page extraction across 20 trusted sources) with **Gemini** (query understanding, search triage, and structured opportunity extraction with strict deadline validation) and streams real-time progress to the UI via Server-Sent Events (SSE).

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
   GEMINI_MODEL=gemini-2.5-flash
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
