const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'posts.db');

function ensureDir() {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
}

let db = null;

function getDb() {
  if (db) return db;
  ensureDir();
  db = new Database(DB_PATH);
  db.exec(`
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
      aiMatched INTEGER DEFAULT 0,
      matchReason TEXT,
      scrapedAt TEXT,
      runId TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_posts_postId ON posts(postId);
    CREATE INDEX IF NOT EXISTS idx_posts_scrapedAt ON posts(scrapedAt);
    CREATE INDEX IF NOT EXISTS idx_posts_aiMatched ON posts(aiMatched);
  `);
  return db;
}

/**
 * @param {object} post - { postId, authorName, authorTitle, authorProfileUrl, postText, postTime, postUrl, likeCount, commentCount, scrapedAt, runId? }
 */
function insertPost(post) {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO posts (postId, authorName, authorTitle, authorProfileUrl, postText, postTime, postUrl, likeCount, commentCount, scrapedAt, runId)
    VALUES (@postId, @authorName, @authorTitle, @authorProfileUrl, @postText, @postTime, @postUrl, @likeCount, @commentCount, @scrapedAt, @runId)
    ON CONFLICT(postId) DO NOTHING
  `);
  stmt.run({
    postId: post.postId ?? '',
    authorName: post.authorName ?? '',
    authorTitle: post.authorTitle ?? '',
    authorProfileUrl: post.authorProfileUrl ?? '',
    postText: post.postText ?? '',
    postTime: post.postTime ?? '',
    postUrl: post.postUrl ?? '',
    likeCount: post.likeCount ?? 0,
    commentCount: post.commentCount ?? 0,
    scrapedAt: post.scrapedAt ?? new Date().toISOString(),
    runId: post.runId ?? null,
  });
}

/**
 * @param {number} hours
 * @returns {string[]} postIds
 */
function getRecentPostIds(hours) {
  const database = getDb();
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const rows = database.prepare('SELECT postId FROM posts WHERE scrapedAt >= ?').all(cutoff);
  return rows.map((r) => r.postId).filter(Boolean);
}

/**
 * @param {string} postId
 * @param {string} reason
 */
function markAsMatched(postId, reason) {
  const database = getDb();
  database.prepare('UPDATE posts SET aiMatched = 1, matchReason = ? WHERE postId = ?').run(reason || '', postId);
}

/**
 * @param {number} limit
 * @returns {object[]}
 */
function getMatchedPosts(limit = 50) {
  const database = getDb();
  return database.prepare('SELECT * FROM posts WHERE aiMatched = 1 ORDER BY scrapedAt DESC LIMIT ?').all(limit);
}

module.exports = {
  getDb,
  insertPost,
  getRecentPostIds,
  markAsMatched,
  getMatchedPosts,
};
