const { saveSession } = require('./session');

/**
 * Log into LinkedIn using credentials from .env.
 * Uses human-like typing (delay) to reduce detection.
 * @param {import('playwright').Page} page
 * @returns {Promise<boolean>} true if login succeeded and we reached feed
 */
async function loginToLinkedIn(page) {
  const email = process.env.LINKEDIN_EMAIL;
  const password = process.env.LINKEDIN_PASSWORD;

  if (!email || !password) {
    throw new Error('LINKEDIN_EMAIL and LINKEDIN_PASSWORD must be set in .env');
  }

  await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });

  await page.waitForSelector('#username', { timeout: 15000 });
  await page.type('#username', email, { delay: 80 });
  await page.type('#password', password, { delay: 80 });

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}),
    page.click('button[type="submit"]'),
  ]);

  const url = page.url();

  if (url.includes('/checkpoint/')) {
    console.log('\n⚠️  2FA / Checkpoint detected. Complete verification in the browser, then press Enter here when you see the feed.');
    await new Promise((resolve) => {
      process.stdin.once('data', resolve);
    });
    // Re-check URL after user continues
    if (page.url().includes('/feed') || page.url().includes('/mynetwork')) {
      await saveSession(page);
      return true;
    }
  }

  if (url.includes('/feed') || url.includes('/mynetwork') || url.includes('linkedin.com/feed')) {
    await saveSession(page);
    return true;
  }

  return false;
}

module.exports = { loginToLinkedIn };
