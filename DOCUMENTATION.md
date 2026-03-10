# LinkedIn Job Post Scraper — AI Agent Project Plan

> **Stack:** Node.js · Playwright (browser automation) · Gemini AI / ChatGPT · node-cron · SQLite

---

## ⚠️ Important Disclaimer

LinkedIn **prohibits scraping** in its [User Agreement (Section 8.2)](https://www.linkedin.com/legal/user-agreement). Using automated bots with personal credentials risks:
- Temporary or **permanent account ban**
- Legal action under the CFAA (Computer Fraud and Abuse Act)

**Recommended safer alternatives:**
1. **LinkedIn Official API** — Apply for partner access at [linkedin.com/developers](https://www.linkedin.com/developers)
2. **RapidAPI LinkedIn scrapers** — Third-party hosted proxies (grey area but lower personal risk)
3. **Use a throwaway/burner LinkedIn account** instead of your personal one

This plan implements the bot approach as requested, but the above risks are real. Proceed with a burner account.

---

## 1. Project Overview

Build a Node.js automation agent that:
1. Logs into LinkedIn via a headless browser (Playwright)
2. Runs a configurable search query every 30 minutes
3. Scrapes all post results from the LinkedIn feed/search
4. Passes raw results + user-defined filters to Gemini AI or ChatGPT
5. Returns a clean, structured list of matching posts with metadata

---

## 2. Folder Structure

```
linkedin-scraper/
├── src/
│   ├── browser/
│   │   ├── launcher.js          # Playwright browser setup
│   │   ├── auth.js              # LinkedIn login handler
│   │   └── session.js           # Cookie/session persistence
│   ├── scraper/
│   │   ├── searchLinkedIn.js    # Execute search with filters
│   │   ├── parsePosts.js        # Extract post data from DOM
│   │   └── scrollAndCollect.js  # Infinite scroll handler
│   ├── ai/
│   │   ├── geminiFilter.js      # Gemini AI integration
│   │   ├── openaiFilter.js      # ChatGPT integration
│   │   └── promptBuilder.js     # Build AI prompt from posts + user filters
│   ├── scheduler/
│   │   └── cron.js              # node-cron 30-min job runner
│   ├── storage/
│   │   ├── db.js                # SQLite setup and queries
│   │   └── deduplicator.js      # Prevent storing duplicate posts
│   ├── output/
│   │   └── formatter.js         # Format final results (JSON / CSV / console)
│   └── config/
│       └── filters.js           # User-defined filter config
├── data/
│   └── posts.db                 # SQLite database
├── logs/
│   └── scraper.log
├── .env                         # Credentials and API keys
├── .env.example
├── package.json
└── index.js                     # Entry point
```

---

## 3. Environment Variables (`.env`)

```env
# LinkedIn Credentials (USE A BURNER ACCOUNT)
LINKEDIN_EMAIL=your@email.com
LINKEDIN_PASSWORD=yourpassword

# AI Provider — choose one
AI_PROVIDER=gemini           # "gemini" or "openai"

# Gemini
GEMINI_API_KEY=your_gemini_api_key

# OpenAI
OPENAI_API_KEY=your_openai_api_key
OPENAI_MODEL=gpt-4o

# Scheduler
CRON_INTERVAL_MINUTES=30

# Search
DEFAULT_SEARCH_QUERY=React Developer hiring
```

---

## 4. Dependencies (`package.json`)

```json
{
  "dependencies": {
    "playwright": "^1.44.0",
    "node-cron": "^3.0.3",
    "dotenv": "^16.4.5",
    "@google/generative-ai": "^0.7.1",
    "openai": "^4.47.1",
    "better-sqlite3": "^9.6.0",
    "winston": "^3.13.0",
    "axios": "^1.7.2"
  },
  "devDependencies": {
    "nodemon": "^3.1.3"
  }
}
```

---

## 5. Module Specifications

### 5.1 `src/browser/launcher.js`
- Launch Playwright with `chromium` in **non-headless mode first** for debugging, then headless for production
- Set a realistic `userAgent` string (mimick real Chrome browser)
- Set viewport to `1280x800`
- Disable `webdriver` flags to avoid bot detection
- Export a `launchBrowser()` function returning `{ browser, page }`

### 5.2 `src/browser/auth.js`
**Function: `loginToLinkedIn(page)`**
- Navigate to `https://www.linkedin.com/login`
- Fill `#username` and `#password` fields using credentials from `.env`
- Click the sign-in button
- Wait for navigation to `linkedin.com/feed`
- Handle 2FA checkpoint: detect if `/checkpoint/` appears in URL and **pause + notify user via console** to complete manually
- On success, save cookies to `data/session.json`

### 5.3 `src/browser/session.js`
**Function: `loadSession(page)`**
- Check if `data/session.json` exists
- If yes, inject saved cookies into page context
- Navigate to `linkedin.com/feed` and verify login status
- If session is expired, fall back to `auth.js` for fresh login

**Function: `saveSession(page)`**
- After successful login, call `page.context().cookies()` and save to `data/session.json`

### 5.4 `src/scraper/searchLinkedIn.js`
**Function: `runSearch(page, query, filters)`**

Default filters object:
```js
{
  query: "React Developer hiring",
  contentType: "posts",       // LinkedIn filter: posts only
  datePosted: "past-week",    // Options: past-24h, past-week, past-month
  sortBy: "date",             // "date" or "relevance"
  language: "en"
}
```

Steps:
1. Navigate to `https://www.linkedin.com/search/results/content/?keywords={encodedQuery}`
2. Append URL params for `datePosted` and `sortBy` filters
3. Wait for the post feed container to load (selector: `.search-results-container`)
4. Call `scrollAndCollect.js` to gather all visible posts
5. Return raw array of post DOM elements

### 5.5 `src/scraper/scrollAndCollect.js`
**Function: `scrollAndCollectPosts(page)`**
- Scroll down in increments using `page.evaluate(() => window.scrollBy(0, 800))`
- After each scroll, wait 1.5–2 seconds (randomized to avoid detection)
- Collect all post elements matching selector: `.fie-impression-container`
- Stop when: no new posts load after 3 consecutive scrolls OR post count exceeds config limit (default: 50 posts)
- Return all collected post element handles

### 5.6 `src/scraper/parsePosts.js`
**Function: `parsePostElements(postHandles)`**

For each post element, extract:
```js
{
  postId: string,           // Unique LinkedIn post ID (from data-id or URL)
  authorName: string,       // Post author's full name
  authorTitle: string,      // Author's LinkedIn headline
  authorProfileUrl: string, // Link to author's profile
  postText: string,         // Full post body text
  postTime: string,         // Raw time string e.g. "2h", "1d", "Jan 1"
  postUrl: string,          // Direct link to post
  likeCount: number,
  commentCount: number,
  scrapedAt: ISO timestamp
}
```

DOM selectors to target:
- Author name: `.update-components-actor__name`
- Author title: `.update-components-actor__description`
- Post text: `.update-components-text`
- Post time: `.update-components-actor__sub-description`
- Engagement: `.social-details-social-counts`

### 5.7 `src/ai/promptBuilder.js`
**Function: `buildPrompt(posts, userFilters)`**

`userFilters` shape:
```js
{
  role: "React Developer",
  minYOE: 2,
  maxYOE: 5,
  jobType: "full-time",       // optional
  location: "Remote",         // optional
  companySize: "startup",     // optional
  customKeywords: ["urgent", "immediate joiner"]
}
```

Prompt template:
```
You are a job post filter assistant.

Below is a list of LinkedIn posts in JSON format. 
Filter and return ONLY the posts that match ALL of the following criteria:
- Role: {{role}}
- Experience: {{minYOE}} to {{maxYOE}} years
- Job Type: {{jobType}}
- Location: {{location}}
- Must contain keywords: {{customKeywords}}

For each matching post, return a JSON array with:
[
  {
    "postId": "...",
    "authorName": "...",
    "postSummary": "One sentence summary of the post",
    "postTime": "...",
    "postUrl": "...",
    "matchReason": "Why this post matches the criteria"
  }
]

Return ONLY the JSON array. No explanation, no markdown.

Posts:
{{posts_json}}
```

### 5.8 `src/ai/geminiFilter.js`
**Function: `filterWithGemini(posts, userFilters)`**
- Import `@google/generative-ai`
- Use model: `gemini-1.5-flash` (fast + cheap for this use case)
- Build prompt via `promptBuilder.js`
- Call `model.generateContent(prompt)`
- Parse JSON response safely (strip markdown fences if present)
- Return structured array of matched posts

### 5.9 `src/ai/openaiFilter.js`
**Function: `filterWithOpenAI(posts, userFilters)`**
- Use `openai` npm package
- Use model from `.env` (default `gpt-4o-mini` for cost efficiency)
- Set `response_format: { type: "json_object" }` for reliable JSON output
- Build prompt via `promptBuilder.js`
- Parse and return structured array

### 5.10 `src/storage/db.js`
**Schema — `posts` table:**
```sql
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  postId TEXT UNIQUE,
  authorName TEXT,
  authorTitle TEXT,
  authorProfileUrl TEXT,
  postText TEXT,
  postTime TEXT,
  postUrl TEXT,
  likeCount INTEGER,
  commentCount INTEGER,
  aiMatched INTEGER DEFAULT 0,   -- 1 if AI flagged as match
  matchReason TEXT,
  scrapedAt TEXT,
  runId TEXT                      -- UUID per cron run for grouping
);
```

**Functions to implement:**
- `insertPost(post)` — insert with `ON CONFLICT(postId) DO NOTHING`
- `getRecentPostIds(hours)` — fetch postIds from last N hours for deduplication
- `markAsMatched(postId, reason)` — update `aiMatched` and `matchReason`
- `getMatchedPosts(limit)` — retrieve AI-matched posts for output

### 5.11 `src/scheduler/cron.js`
**Function: `startScheduler()`**
- Use `node-cron` with schedule `*/30 * * * *`
- Each run:
  1. Generate a `runId` (UUID)
  2. Log `[runId] Starting LinkedIn scrape at {timestamp}`
  3. Load/verify browser session
  4. Execute search with default + user filters
  5. Parse and deduplicate posts (skip already seen postIds)
  6. Store new posts in SQLite
  7. Send new posts batch to AI filter
  8. Store AI matches back to DB
  9. Print matched results to console (formatted)
  10. Log completion + stats (`X posts scraped, Y matched`)
- Wrap entire run in try/catch — on error, log and wait for next cycle (don't crash)

### 5.12 `src/config/filters.js`
User-editable config file:
```js
module.exports = {
  search: {
    query: "React Developer hiring",
    datePosted: "past-week",
    sortBy: "date",
    maxPostsPerRun: 50
  },
  aiFilters: {
    role: "React Developer",
    minYOE: 2,
    maxYOE: 4,
    jobType: "full-time",
    location: "Remote",
    customKeywords: ["hiring", "urgent", "immediate"]
  },
  output: {
    printToConsole: true,
    saveToCSV: false,         // future feature
    csvPath: "./data/results.csv"
  }
};
```

---

## 6. Main Entry Point (`index.js`)

```js
// 1. Load .env
// 2. Import scheduler
// 3. Print startup banner with config summary
// 4. Call startScheduler()
// 5. Also run one immediate cycle on startup (don't wait 30 mins first)
```

---

## 7. Anti-Detection Measures (Important)

Implement these to reduce ban risk:

| Measure | Implementation |
|---|---|
| Random scroll delays | `Math.random() * 1000 + 1500` ms between scrolls |
| Human-like typing | Use `page.type()` with `delay: 80` instead of `fill()` |
| Randomize cron timing | Run at 30min ± 5min random offset |
| Realistic user agent | Set Chrome 124 UA string |
| Disable automation flags | `--disable-blink-features=AutomationControlled` |
| Use session cookies | Avoid re-login every run |
| Limit posts per run | Cap at 50 posts, don't aggressively scroll |
| Avoid peak hours | Optional: skip runs between 9–10 AM (high traffic) |

---

## 8. Sample Output Format (Console)

```
╔══════════════════════════════════════════════╗
║  LinkedIn Job Scraper — Run #42              ║
║  Time: 2026-01-01 12:30:00                   ║
║  Posts Scraped: 34  |  AI Matches: 6         ║
╚══════════════════════════════════════════════╝

✅ MATCH 1
   Post By:   Rahul Sharma (Tech Lead @ Startup XYZ)
   Posted:    Jan 1, 2026 · 11:45 AM
   Summary:   Hiring React Developer with 2+ YOE for a remote full-time role.
   Why Match: Mentions React, 2 YOE, remote, and "immediate joiner"
   Link:      https://linkedin.com/posts/rahulsharma_...

✅ MATCH 2
   ...
```

---

## 9. Build Phases

### Phase 1 — Core Scraper (Days 1–3)
- [ ] Set up Node.js project, install dependencies
- [ ] Implement `launcher.js` and `auth.js`
- [ ] Implement session persistence
- [ ] Implement `searchLinkedIn.js` with hardcoded query
- [ ] Implement `scrollAndCollect.js`
- [ ] Implement `parsePosts.js`
- [ ] Test: run manually and print raw post data to console

### Phase 2 — Storage + Deduplication (Day 4)
- [ ] Set up SQLite schema with `better-sqlite3`
- [ ] Implement `insertPost` with deduplication
- [ ] Test: run twice, verify no duplicates stored

### Phase 3 — AI Integration (Days 5–6)
- [ ] Implement `promptBuilder.js`
- [ ] Implement `geminiFilter.js`
- [ ] Implement `openaiFilter.js`
- [ ] Test: pass 10 sample posts and verify AI returns correct matches
- [ ] Tune prompt for better accuracy

### Phase 4 — Scheduler + Config (Day 7)
- [ ] Implement `cron.js` with `node-cron`
- [ ] Implement `filters.js` config
- [ ] Wire everything in `index.js`
- [ ] Test full 30-min cycle end to end

### Phase 5 — Hardening (Day 8)
- [ ] Add all anti-detection measures
- [ ] Add `winston` logging to file
- [ ] Add error recovery (session refresh on expiry)
- [ ] Test with 3+ consecutive runs

---

## 10. Known Limitations & Edge Cases

| Issue | Handling |
|---|---|
| LinkedIn 2FA on login | Pause and prompt user in terminal |
| Session expiry mid-run | Detect redirect to `/login`, re-authenticate |
| LinkedIn DOM changes | Selectors may break — use multiple fallback selectors |
| Rate limiting / CAPTCHA | Detect and back off for 10 minutes, log warning |
| AI token limits | Batch posts in groups of 20 if total count exceeds ~15k tokens |
| Post time is relative ("2h ago") | Store raw string; optionally parse to absolute timestamp |

---

## 11. Future Enhancements

- [ ] Telegram / Slack / Email notification when new matches are found
- [ ] Web dashboard (Express + simple HTML) to view matched posts
- [ ] CSV export of matches
- [ ] Support multiple search queries in one run
- [ ] Auto-apply or DM feature (high risk — not recommended)
- [ ] Switch to LinkedIn API if access is granted

---

*Generated for AI agent execution. All module names, selectors, and interfaces are defined above. Build each module independently and wire together in `index.js`.*