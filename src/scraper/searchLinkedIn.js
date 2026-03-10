const { scrollAndCollectPosts } = require('./scrollAndCollect');
const { logger } = require('../utils/logger');

const log = logger.child({ module: 'search' });
const BASE_URL = 'https://www.linkedin.com/search/results/content/';

/**
 * Run LinkedIn content search with filters and collect post elements.
 * @param {import('playwright').Page} page
 * @param {string} query - Search keywords
 * @param {object} filters - { datePosted, sortBy, maxPostsPerRun }
 * @returns {Promise<import('playwright').ElementHandle[]>}
 */
async function runSearch(page, query, filters = {}) {
  const {
    datePosted = 'past-week',
    sortBy = 'date',
    maxPostsPerRun = 50,
  } = filters;

  log.info('Starting LinkedIn content search', {
    query,
    datePosted,
    sortBy,
    maxPostsPerRun,
  });

  // LinkedIn faceted search: origin + sortBy/datePosted as JSON arrays
  const sortByValue = sortBy === 'date' ? 'date_posted' : sortBy;
  const params = new URLSearchParams({
    keywords: query,
    origin: 'FACETED_SEARCH',
    sortBy: JSON.stringify([sortByValue]),
    datePosted: JSON.stringify([datePosted]),
  });

  const url = `${BASE_URL}?${params.toString()}`;

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    log.info('Search page loaded', { url: url.slice(0, 80) + '…' });
  } catch (err) {
    log.error('Failed to load search page', { message: err.message, url });
    throw err;
  }

  const containerFound = await page
    .waitForSelector('.search-results-container', { timeout: 20000 })
    .then(() => true)
    .catch(() => false);

  if (!containerFound) {
    log.warn('Search results container not found within timeout; continuing anyway');
  } else {
    log.info('Search results container ready');
  }

  const postHandles = await scrollAndCollectPosts(page, { maxPostsPerRun });
  log.info('Scroll and collect finished', { postCount: postHandles.length });
  return postHandles;
}

module.exports = { runSearch };
