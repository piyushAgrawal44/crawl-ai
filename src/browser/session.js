const path = require('path');
const fs = require('fs');

const SESSION_PATH = path.join(process.cwd(), 'data', 'session.json');

function ensureDataDir() {
  const dataDir = path.dirname(SESSION_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}

/**
 * Load saved cookies into page context and verify we're logged in.
 * @param {import('playwright').Page} page
 * @returns {Promise<boolean>} true if session was valid and we're on feed
 */
async function loadSession(page) {
  if (!fs.existsSync(SESSION_PATH)) {
    return false;
  }

  ensureDataDir();
  const raw = fs.readFileSync(SESSION_PATH, 'utf8');
  let cookies;
  try {
    cookies = JSON.parse(raw);
  } catch {
    return false;
  }

  if (!Array.isArray(cookies) || cookies.length === 0) {
    return false;
  }

  const context = page.context();
  await context.addCookies(cookies);

  // Use domcontentloaded — LinkedIn feed rarely reaches networkidle due to ongoing requests
  await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  const url = page.url();

  if (url.includes('/login') || url.includes('/checkpoint/')) {
    return false;
  }

  return true;
}

/**
 * Save current context cookies to data/session.json.
 * @param {import('playwright').Page} page
 */
async function saveSession(page) {
  ensureDataDir();
  const context = page.context();
  const cookies = await context.cookies();
  fs.writeFileSync(SESSION_PATH, JSON.stringify(cookies, null, 2), 'utf8');
}

module.exports = { loadSession, saveSession };
