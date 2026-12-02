import fs from "node:fs";
import path from "node:path";
import { TRUSTED_SOURCES } from "../config/sources";
import { fetchTinyFishUrls } from "../lib/tinyfish";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocal();

  if (!process.env.TINYFISH_API_KEY) {
    console.error("Error: TINYFISH_API_KEY is not set in .env.local or environment.");
    process.exit(1);
  }

  console.log(`Testing ${TRUSTED_SOURCES.length} trusted sources with TinyFish Fetch...\n`);
  const urls = TRUSTED_SOURCES.map((s) => s.url);
  const { pages, errors } = await fetchTinyFishUrls(urls, { bypassCache: true });

  const rows = TRUSTED_SOURCES.map((src) => {
    const err = errors.get(src.url);
    const page = pages.get(src.url);

    if (err || !page) {
      return {
        Name: src.name,
        Status: "failed",
        Chars: 0,
        Preview: (err || "Fetch failed").slice(0, 120),
      };
    }

    const text = page.text ?? "";
    const status = text.length >= 500 ? "ok" : "thin";
    const preview = text.replace(/\s+/g, " ").trim().slice(0, 120);

    return {
      Name: src.name,
      Status: status,
      Chars: text.length,
      Preview: preview,
    };
  });

  console.table(rows);
}

main().catch((err) => {
  console.error("test:sources failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
