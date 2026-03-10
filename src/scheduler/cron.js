const { launchBrowser } = require('../browser/launcher');
const { loadSession } = require('../browser/session');
const { loginToLinkedIn } = require('../browser/auth');
const { runSearch } = require('../scraper/searchLinkedIn');
const { parsePostElements } = require('../scraper/parsePosts');
const { insertPost, markAsMatched } = require('../storage/db');
const { deduplicatePosts } = require('../storage/deduplicator');
const { filterWithGemini } = require('../ai/geminiFilter');
const { filterWithOpenAI } = require('../ai/openaiFilter');
const config = require('../config/filters');
const { formatRunBanner, formatMatches } = require('../output/formatter');
const { logLinkedInFetch } = require('../output/linkedinFetchLogger');

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isInPeakSkipWindow() {
  const { skipPeakHour } = config;
  if (!skipPeakHour?.enabled) return false;
  const hour = new Date().getHours();
  const start = skipPeakHour.startHour ?? 9;
  const end = skipPeakHour.endHour ?? 10;
  return hour >= start && hour < end;
}

async function runOneCycle(logger) {
  const runId = uuid();
  const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  logger?.info?.(`[${runId}] Starting LinkedIn scrape at ${timestamp}`);

  if (isInPeakSkipWindow()) {
    logger?.info?.('Skipping run (peak hour window)');
    return;
  }

  let browser;
  try {
    const { browser: b, page } = await launchBrowser();
    browser = b;

    const sessionOk = await loadSession(page);
    if (!sessionOk) {
      logger?.info?.('No valid session, logging in...');
      const loggedIn = await loginToLinkedIn(page);
      if (!loggedIn) {
        logger?.error?.('Login failed');
        return;
      }
    }

    if (page.url().includes('/login')) {
      const loggedIn = await loginToLinkedIn(page);
      if (!loggedIn) {
        logger?.error?.('Session expired, re-login failed');
        return;
      }
    }

    const { query, datePosted, sortBy, maxPostsPerRun } = config.search;
    const postHandles = await runSearch(page, query, {
      datePosted,
      sortBy,
      maxPostsPerRun,
    });

    const parsed = await parsePostElements(page, postHandles);
    const newPosts = deduplicatePosts(parsed, 24);

    for (const post of newPosts) {
      insertPost({ ...post, runId });
    }

    // Log all fetched LinkedIn results to a separate file before AI filter
    logLinkedInFetch(runId, timestamp, parsed);

    let matches = [];
    if (newPosts.length > 0) {
      const provider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
      const userFilters = config.aiFilters;
      try {
        if (provider === 'openai') {
          matches = await filterWithOpenAI(newPosts, userFilters);
        } else {
          matches = await filterWithGemini(newPosts, userFilters);
        }
      } catch (err) {
        logger?.error?.('AI filter error', {
          message: err.message,
          stack: err.stack,
          name: err.name,
          code: err.code,
        });
        console.error('AI filter error:', err.message);
        if (err.stack) console.error(err.stack);
      }

      for (const m of matches) {
        if (m.postId) {
          markAsMatched(m.postId, m.matchReason);
        }
      }
    }

    const scrapedCount = parsed.length;
    const matchedCount = matches.length;

    if (config.output.printToConsole) {
      console.log(formatRunBanner(runId, timestamp, scrapedCount, matchedCount));
      console.log(formatMatches(matches));
    }

    logger?.info?.(`[${runId}] Complete. Posts scraped: ${scrapedCount}, AI matches: ${matchedCount}`);
  } catch (err) {
    logger?.error?.(`[${runId}] Error`, err);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

function startScheduler(logger) {
  const baseMinutes = parseInt(process.env.CRON_INTERVAL_MINUTES, 10) || 30;
  const baseMs = baseMinutes * 60 * 1000;

  function scheduleNext() {
    const offsetMs = (Math.random() * 10 - 5) * 60 * 1000; // ±5 min per run
    const delay = Math.max(60000, baseMs + offsetMs);
    logger?.info?.(`Next run in ${Math.round(delay / 60000)} minutes`);
    setTimeout(() => {
      runOneCycle(logger).catch((err) => logger?.error?.('Scheduler cycle error', err));
      scheduleNext();
    }, delay);
  }

  scheduleNext();
  return { runOneCycle };
}

module.exports = { startScheduler, runOneCycle };
