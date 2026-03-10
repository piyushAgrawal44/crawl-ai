const OpenAI = require('openai');
const { buildPrompt, chunkPosts } = require('./promptBuilder');

const CHUNK_SIZE = 20;
const CHAR_LIMIT = 15000;

function stripMarkdownFences(text) {
  if (!text || typeof text !== 'string') return text;
  return text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

function parseJsonArray(str) {
  const cleaned = stripMarkdownFences(str);
  try {
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed : parsed.matches != null ? parsed.matches : [parsed];
  } catch {
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      return JSON.parse(match[0]);
    }
    return [];
  }
}

/**
 * @param {object[]} posts
 * @param {object} userFilters
 * @returns {Promise<object[]>} Array of { postId, authorName, postSummary, postTime, postUrl, matchReason }
 */
async function filterWithOpenAI(posts, userFilters) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not set in .env');
  }

  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const openai = new OpenAI({ apiKey });

  const fullPrompt = buildPrompt(posts, userFilters);
  if (fullPrompt.length <= CHAR_LIMIT && posts.length <= CHUNK_SIZE) {
    const completion = await openai.chat.completions.create({
      model,
      messages: [{ role: 'user', content: fullPrompt }],
      response_format: { type: 'json_object' },
    });
    const content = completion.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(content);
    const arr = Array.isArray(parsed) ? parsed : parsed.matches ?? parsed.results ?? [parsed];
    return arr;
  }

  const chunks = chunkPosts(posts, CHUNK_SIZE);
  const allMatches = [];
  for (const chunk of chunks) {
    const prompt = buildPrompt(chunk, userFilters);
    const completion = await openai.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    });
    const content = completion.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(content);
    const arr = Array.isArray(parsed) ? parsed : parsed.matches ?? parsed.results ?? [parsed];
    allMatches.push(...arr);
  }
  return allMatches;
}

module.exports = { filterWithOpenAI };
