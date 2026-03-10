const path = require('path');
const fs = require('fs');

const LOG_DIR = path.join(process.cwd(), 'logs');
const FETCH_LOG_FILE = path.join(LOG_DIR, 'linkedin-fetch.log');

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

/**
 * Append raw LinkedIn fetch results for a run to logs/linkedin-fetch.log.
 * Call this after scraping and before AI filter.
 * @param {string} runId
 * @param {string} timestamp
 * @param {object[]} posts - Parsed posts from LinkedIn (new or all for this run)
 */
function logLinkedInFetch(runId, timestamp, posts) {
  ensureLogDir();
  const header = `\n${'='.repeat(80)}\nRun: ${runId}  |  Time: ${timestamp}  |  Posts: ${posts.length}\n${'='.repeat(80)}\n`;
  const body = JSON.stringify(posts, null, 2);
  fs.appendFileSync(FETCH_LOG_FILE, header + body + '\n', 'utf8');
}

module.exports = { logLinkedInFetch };
