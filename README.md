# LinkedIn Job Post Scraper

Node.js automation that logs into LinkedIn, runs a configurable content search on a schedule, scrapes post results, and filters them with Gemini or OpenAI to return matching job posts.

**Stack:** Node.js, Playwright, SQLite, Winston, Gemini AI / OpenAI.

---

## Disclaimer

LinkedIn prohibits scraping in its [User Agreement](https://www.linkedin.com/legal/user-agreement). Using this tool with your main account can lead to temporary or permanent account restrictions. **Use a burner/throwaway LinkedIn account only.** Prefer LinkedIn’s official API or approved partners when possible.

---

## Prerequisites

- **Node.js** 18+
- **npm** (or yarn/pnpm)

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Install Playwright browser (Chromium)

```bash
npx playwright install chromium
```

### 3. Environment variables

Copy the example env file and edit it with your values:

```bash
cp .env.example .env
```

Edit `.env` and set at least:

- **LinkedIn (use a burner account):** `LINKEDIN_EMAIL`, `LINKEDIN_PASSWORD`
- **AI (one provider):**
  - Gemini: `AI_PROVIDER=gemini` and `GEMINI_API_KEY=...`
  - OpenAI: `AI_PROVIDER=openai`, `OPENAI_API_KEY=...`, and optionally `OPENAI_MODEL=gpt-4o-mini`

Optional:

- `CRON_INTERVAL_MINUTES=30` — minutes between runs (default 30)
- `DEFAULT_SEARCH_QUERY=...` — default search query (can also be set in `src/config/filters.js`)
- `HEADLESS=true` — run browser in headless mode (default `false` for first-time login/2FA)

---

## How to run

**Start the scraper (one immediate run, then every N minutes):**

```bash
npm start
```

Or:

```bash
node index.js
```

**Development (auto-restart on file changes):**

```bash
npm run dev
```

On first run you may need to complete LinkedIn login or 2FA in the browser window. Session cookies are saved under `data/session.json` so later runs can reuse the session.

---

## What it does

1. Loads or restores LinkedIn session from `data/session.json`.
2. If not logged in, opens the login page and types credentials (2FA must be completed manually if prompted).
3. Navigates to content search with the configured query and filters.
4. Scrolls the feed, collects post elements, and parses them into structured records.
5. Deduplicates against existing posts in SQLite (`data/posts.db`).
6. Sends new posts to Gemini or OpenAI (per `AI_PROVIDER`) with your filter criteria from `src/config/filters.js`.
7. Marks AI-matched posts in the DB and prints a summary to the console (and to `logs/scraper.log`).

---

## Config

- **Search and AI filters:** Edit [src/config/filters.js](src/config/filters.js) (query, date range, role, YOE, keywords, etc.).
- **Environment:** [.env](.env.example) (credentials, API keys, cron interval, default query).

---

## Output

- **Console:** Startup banner and, after each run, a box with run id, time, posts scraped, AI matches, and a formatted list of matches.
- **Log files:**
  - `logs/scraper.log` — Winston (run lifecycle, errors).
  - `logs/linkedin-fetch.log` — Raw LinkedIn posts for each run (appended before AI filter).
- **Database:** `data/posts.db` (SQLite) with all scraped posts and AI match flags.

---

## Troubleshooting

- **Timeout on feed or search:** The app uses `domcontentloaded` and 45s timeouts for LinkedIn pages. If you still see timeouts, check your network and try increasing timeouts in `src/browser/session.js` and `src/scraper/searchLinkedIn.js`.
- **Login / 2FA:** Run with `HEADLESS=false`, complete login or 2FA in the opened browser, then you can switch to `HEADLESS=true` for scheduled runs.
- **Session expired:** Delete `data/session.json` and run again to log in and save a new session.
- **AI filter error:** The full error (message, stack, code) is written to `logs/scraper.log` and printed to the console. Check API key, quota, and that the model name is valid (e.g. `gemini-1.5-flash`, `gpt-4o-mini`).
