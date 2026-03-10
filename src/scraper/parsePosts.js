const { logger } = require('../utils/logger');

const log = logger.child({ module: 'parse' });

// Legacy LinkedIn DOM (older class names and data-control-name)
const SELECTORS_LEGACY = {
  authorName: '.update-components-actor__single-line-truncate',
  authorTitle: '.update-components-actor__description',
  authorProfile: 'a[data-control-name="actor_container"]',
  postText: '.update-components-text',
  postTime: '.update-components-actor__sub-description',
  engagement: '.social-details-social-counts',
  postLink: 'a[data-control-name="view_activity"]',
};

// New LinkedIn DOM (data-view-name and current feed structure)
const SELECTORS_NEW = {
  authorProfile: 'a[data-view-name="feed-actor-image"]',
  authorBlock: 'a[data-view-name="feed-actor-image"]', // same link's parent area has name/title
  postText: '[data-view-name="feed-commentary"]',
  postTextExpandable: '[data-view-name="feed-commentary"] [data-testid="expandable-text-box"]',
  postTime: '[data-view-name="feed-commentary"]', // time is in author block; we'll use a different strategy
  engagementReactions: '[data-view-name="feed-reaction-count"]',
  engagementComments: '[data-view-name="feed-comment-count"]',
  trackingScope: '[data-view-tracking-scope]',
};

function parseNumber(str) {
  if (str == null || str === '') return 0;
  const n = parseInt(String(str).replace(/\D/g, ''), 10);
  return isNaN(n) ? 0 : n;
}

/** djb2 hash for deterministic fingerprint when postId cannot be extracted. */
function djb2Hash(str) {
  if (str == null) return '0';
  let h = 5381;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) + s.charCodeAt(i);
  }
  return (h >>> 0).toString(36);
}

/**
 * Parse "X reactions" and "Y comments" from engagement string (legacy DOM).
 * @param {string} engagementText
 * @returns {{ likeCount: number, commentCount: number }}
 */
function parseEngagementLegacy(engagementText) {
  let likeCount = 0;
  let commentCount = 0;
  if (engagementText) {
    const reactionsMatch = engagementText.match(/(\d+)\s*reactions?/i);
    const commentsMatch = engagementText.match(/(\d+)\s*comments?/i);
    if (reactionsMatch) likeCount = parseNumber(reactionsMatch[1]);
    if (commentsMatch) commentCount = parseNumber(commentsMatch[1]);
    if (likeCount === 0 && commentCount === 0) {
      likeCount = parseNumber(engagementText);
    }
  }
  return { likeCount, commentCount };
}

/**
 * Parse post element handles into structured objects.
 * Supports both legacy and new LinkedIn DOM; tries new DOM first, falls back to legacy.
 * @param {import('playwright').Page} page
 * @param {import('playwright').ElementHandle[]} postHandles
 * @returns {Promise<object[]>}
 */
async function parsePostElements(page, postHandles) {
  const results = [];
  const scrapedAt = new Date().toISOString();
  const totalHandles = postHandles.length;

  log.info('Starting parse of post elements', { totalHandles });

  let parsed = 0;
  let skipped = 0;
  const PROGRESS_INTERVAL = 10;

  for (let i = 0; i < postHandles.length; i++) {
    const handle = postHandles[i];
    try {
      const post = await handle.evaluate((el, { legacy, newSel }) => {
        const getText = (selector, root = el) => {
          const node = root.querySelector(selector);
          return node ? node.textContent?.trim() || '' : '';
        };
        const getHref = (selector, root = el) => {
          const node = root.querySelector(selector);
          return node ? node.getAttribute('href') || '' : '';
        };

        // --- postId: data-id / data-urn (legacy) or data-view-tracking-scope (new) or componentkey or activity link ---
        let postId = el.getAttribute('data-id') || el.getAttribute('data-urn') || '';
        if (!postId) {
          const scopeNodes = el.querySelectorAll(newSel.trackingScope);
          for (const scopeNode of scopeNodes) {
            try {
              const raw = scopeNode.getAttribute('data-view-tracking-scope') || '';
              const unescaped = raw.replace(/&quot;/g, '"');
              const parsed = JSON.parse(unescaped);
              const arr = Array.isArray(parsed) ? parsed : (parsed != null ? [parsed] : []);
              for (const item of arr) {
                const breadcrumb = item?.breadcrumb;
                if (breadcrumb?.breadcrumbType !== 'FEED_UPDATE_SERVED') continue;
                const content = breadcrumb.content;
                if (!content || content.type !== 'Buffer' || !Array.isArray(content.data)) continue;
                const data = content.data;
                const str = new TextDecoder().decode(new Uint8Array(data));
                const obj = JSON.parse(str);
                if (obj.updateUrn) {
                  postId = obj.updateUrn;
                  break;
                }
              }
              if (postId) break;
            } catch (_) {}
          }
        }
        if (!postId) {
          postId = el.getAttribute('componentkey') || (el.querySelector('[componentkey]')?.getAttribute('componentkey')) || '';
        }
        if (!postId) {
          const activityLink = el.querySelector('a[href*="feed/update"]') || el.querySelector('a[href*="activity"]') || el.querySelector('a[href*="recent-activity"]');
          const href = activityLink ? (activityLink.getAttribute('href') || '') : '';
          const urnMatch = href.match(/urn:li:activity:(\d+)/);
          const pathMatch = href.match(/\/feed\/update\/(urn:li:activity:\d+)/);
          if (urnMatch) postId = urnMatch[0];
          else if (pathMatch) postId = pathMatch[1];
          else if (href.includes('activity=')) {
            const m = href.match(/activity=(\d+)/);
            if (m) postId = `urn:li:activity:${m[1]}`;
          }
        }
        if (!postId) {
          postId = `unknown-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        }

        // --- Author: try new DOM first (sibling <a> of actor image has name/title/time in 3 <p>s) ---
        let authorProfileUrl = '';
        let authorName = '';
        let authorTitle = '';
        let postTimeFromBlock = '';
        const newAuthorLink = el.querySelector(newSel.authorProfile);
        let nextA = null;
        if (newAuthorLink) {
          let href = newAuthorLink.getAttribute('href') || '';
          if (href) {
            authorProfileUrl = href.startsWith('http') ? href : `https://www.linkedin.com${href.startsWith('/') ? '' : '/'}${href}`;
          }
          nextA = (newAuthorLink.nextElementSibling?.tagName === 'A' ? newAuthorLink.nextElementSibling : null) ||
            newAuthorLink.parentElement?.querySelector('a[href*="/in/"]:not([data-view-name="feed-actor-image"])');
          if (!authorProfileUrl && nextA && nextA.tagName === 'A') {
            href = nextA.getAttribute('href') || '';
            if (href) authorProfileUrl = href.startsWith('http') ? href : `https://www.linkedin.com${href.startsWith('/') ? '' : '/'}${href}`;
          }
          if (nextA && nextA.tagName === 'A') {
            const ps = nextA.querySelectorAll('p');
            if (ps.length >= 1) {
              const firstP = ps[0];
              const nameSpan = firstP.querySelector('span[aria-hidden="true"]');
              const nameText = nameSpan ? nameSpan.textContent?.trim() || '' : '';
              authorName = nameText.split(/\s*•\s*/)[0].trim();
            }
            if (ps.length >= 2) {
              const titleP = ps[1];
              const titleSpan = titleP.querySelector('span[aria-hidden="true"]');
              authorTitle = (titleSpan ? titleSpan.textContent?.trim() : titleP.textContent?.trim()) || '';
            }
            if (ps.length >= 3) {
              const timeP = ps[2];
              const timeSpan = timeP.querySelector('span[aria-hidden="true"]');
              postTimeFromBlock = (timeSpan ? timeSpan.textContent?.trim() : timeP.textContent?.trim()) || '';
            }
          }
        }
        if (!authorName || !authorProfileUrl) {
          const legLink = el.querySelector(legacy.authorProfile);
          if (legLink) {
            const href = legLink.getAttribute('href') || '';
            authorProfileUrl = href.startsWith('http') ? href : `https://www.linkedin.com${href.startsWith('/') ? '' : '/'}${href}`;
          }
          if (!authorName) authorName = getText(legacy.authorName);
          if (!authorTitle) authorTitle = getText(legacy.authorTitle);
        }

        // --- Post text: new then legacy ---
        let postText = '';
        const commentary = el.querySelector(newSel.postText);
        if (commentary) {
          const expandable = commentary.querySelector(newSel.postTextExpandable);
          postText = (expandable || commentary).textContent?.trim() || '';
        }
        if (!postText) postText = getText(legacy.postText);

        // --- Post time (normalize: keep only first segment before "•", e.g. "13h" not full tooltip) ---
        let postTime = postTimeFromBlock || getText(legacy.postTime);
        postTime = (postTime || '').split('•')[0].trim();

        // --- Engagement: new DOM has separate reaction and comment ---
        let reactionText = '';
        let commentText = '';
        const reactionEl = el.querySelector(newSel.engagementReactions);
        const commentEl = el.querySelector(newSel.engagementComments);
        if (reactionEl) reactionText = reactionEl.textContent?.trim() || '';
        if (commentEl) commentText = commentEl.textContent?.trim() || '';
        const engagementTextLegacy = getText(legacy.engagement);

        // --- Post URL: legacy link or build from URN ---
        let postUrl = getHref(legacy.postLink);
        if (!postUrl && postId && postId.startsWith('urn:li:activity:')) {
          const activityId = postId.replace('urn:li:activity:', '');
          postUrl = `https://www.linkedin.com/feed/update/${postId}/`;
        }
        if (postUrl && !postUrl.startsWith('http')) {
          postUrl = `https://www.linkedin.com${postUrl.startsWith('/') ? '' : '/'}${postUrl}`;
        }

        return {
          postId,
          authorName,
          authorTitle,
          authorProfileUrl,
          postText,
          postTime,
          postUrl,
          reactionText,
          commentText,
          engagementTextLegacy,
        };
      }, { legacy: SELECTORS_LEGACY, newSel: SELECTORS_NEW });

      const hasNewEngagement = post.reactionText || post.commentText;
      let likeCount = 0;
      let commentCount = 0;
      if (hasNewEngagement) {
        likeCount = parseNumber(post.reactionText);
        commentCount = parseNumber(post.commentText);
      } else {
        const parsed = parseEngagementLegacy(post.engagementTextLegacy);
        likeCount = parsed.likeCount;
        commentCount = parsed.commentCount;
      }

      let postId = post.postId;
      if (!postId || postId.startsWith('unknown-')) {
        const fingerprint = post.authorName + '|' + post.postTime + '|' + (post.postText || '').slice(0, 200);
        postId = 'fp-' + djb2Hash(fingerprint);
      }

      results.push({
        postId,
        authorName: post.authorName,
        authorTitle: post.authorTitle,
        authorProfileUrl: post.authorProfileUrl,
        postText: post.postText,
        postTime: post.postTime,
        postUrl: post.postUrl,
        likeCount,
        commentCount,
        scrapedAt,
      });
      parsed++;
      if (parsed % PROGRESS_INTERVAL === 0) {
        log.info('Parse progress', { parsed, total: totalHandles, index: i + 1 });
      }
    } catch (err) {
      skipped++;
      log.warn('Failed to parse post element', {
        index: i + 1,
        total: totalHandles,
        message: err.message,
      });
    }
  }

  log.info('Parse complete', {
    parsed,
    skipped,
    totalHandles,
    successRate: totalHandles ? `${((parsed / totalHandles) * 100).toFixed(1)}%` : '0%',
  });

  return results;
}

module.exports = { parsePostElements };