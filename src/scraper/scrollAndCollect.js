const { logger } = require('../utils/logger');

const log = logger.child({ module: 'scroll' });

/**
 * Scroll the feed and collect all post element handles until no new posts or limit reached.
 * @param {import('playwright').Page} page
 * @param {{ maxPostsPerRun?: number }} options
 * @returns {Promise<import('playwright').ElementHandle[]>}
 */
async function scrollAndCollectPosts(page, options = {}) {
  const { maxPostsPerRun = 50 } = options;
  const POST_SELECTOR = '.fie-impression-container';
  const NO_NEW_SCROLLS = 3;
  const SCROLL_PX = 800;
  const MIN_DELAY = 1500;
  const MAX_DELAY_EXTRA = 1000;

  const delay = () => new Promise((r) => setTimeout(r, MIN_DELAY + Math.random() * MAX_DELAY_EXTRA));

  log.info('Starting scroll and collect', { maxPostsPerRun });

  let previousCount = 0;
  let noNewCount = 0;
  const seenIds = new Set();
  let scrollRound = 0;

  while (noNewCount < NO_NEW_SCROLLS) {
    scrollRound++;
    const handles = await page.$$(POST_SELECTOR);
    let currentCount = 0;
    const newHandles = [];

    for (const handle of handles) {
      const id = await handle.getAttribute('data-id').catch(() => null);
      const key = id || (await handle.evaluate((el) => el.innerHTML?.slice(0, 100) || ''));
      if (!seenIds.has(key)) {
        seenIds.add(key);
        newHandles.push(handle);
      }
      currentCount++;
    }

    const newThisRound = newHandles.length;
    if (currentCount > previousCount) {
      noNewCount = 0;
      log.info('Scroll round: new posts found', {
        round: scrollRound,
        totalVisible: currentCount,
        newThisRound,
        progress: `${currentCount}/${maxPostsPerRun}`,
      });
    } else {
      noNewCount++;
      log.info('Scroll round: no new posts', {
        round: scrollRound,
        totalVisible: currentCount,
        noNewCount,
        noNewLimit: NO_NEW_SCROLLS,
      });
    }
    previousCount = currentCount;

    if (currentCount >= maxPostsPerRun) {
      log.info('Reached post limit, stopping scroll', { totalVisible: currentCount, maxPostsPerRun });
      break;
    }

    await page.evaluate((px) => window.scrollBy(0, px), SCROLL_PX);
    await delay();
  }

  const allHandles = await page.$$(POST_SELECTOR);
  const returned = allHandles.slice(0, maxPostsPerRun);
  log.info('Scroll and collect complete', {
    totalCollected: returned.length,
    scrollRounds: scrollRound,
  });
  return returned;
}

module.exports = { scrollAndCollectPosts };
