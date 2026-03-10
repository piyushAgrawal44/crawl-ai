const { getRecentPostIds } = require('./db');

/**
 * Filter out posts that already exist in DB (by postId) within the last N hours.
 * @param {object[]} posts - Array of parsed post objects with postId
 * @param {number} hours - Look back window for recent postIds (default 24)
 * @returns {object[]} New posts only
 */
function deduplicatePosts(posts, hours = 24) {
  const recentIds = new Set(getRecentPostIds(hours));
  return posts.filter((p) => p.postId && !recentIds.has(p.postId));
}

module.exports = { deduplicatePosts };
