/**
 * @param {string} runId
 * @param {string} timestamp
 * @param {number} scrapedCount
 * @param {number} matchedCount
 * @returns {string}
 */
function formatRunBanner(runId, timestamp, scrapedCount, matchedCount) {
  const shortId = runId.slice(0, 8);
  const line = '═'.repeat(44);
  return [
    `╔${line}╗`,
    `║  LinkedIn Job Scraper — Run #${shortId}              ║`,
    `║  Time: ${timestamp}                   ║`,
    `║  Posts Scraped: ${String(scrapedCount).padStart(3)}  |  AI Matches: ${String(matchedCount).padStart(3)}         ║`,
    `╚${line}╝`,
    '',
  ].join('\n');
}

/**
 * @param {object[]} matches - { postId, authorName, authorTitle?, postSummary, postTime, postUrl, matchReason }
 * @returns {string}
 */
function formatMatches(matches) {
  if (!matches || matches.length === 0) {
    return 'No matches this run.';
  }
  const lines = [];
  matches.forEach((m, i) => {
    const by = m.authorTitle ? `${m.authorName} (${m.authorTitle})` : m.authorName;
    lines.push(`✅ MATCH ${i + 1}`);
    lines.push(`   Post By:   ${by}`);
    lines.push(`   Posted:    ${m.postTime || '—'}`);
    lines.push(`   Summary:   ${m.postSummary || '—'}`);
    lines.push(`   Why Match: ${m.matchReason || '—'}`);
    lines.push(`   Link:      ${m.postUrl || '—'}`);
    lines.push('');
  });
  return lines.join('\n');
}

module.exports = { formatRunBanner, formatMatches };
