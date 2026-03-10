const { GoogleGenerativeAI } = require('@google/generative-ai');
const { buildPrompt, chunkPosts } = require('./promptBuilder');

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
const CHUNK_SIZE = parseInt(process.env.GEMINI_CHUNK_SIZE, 10) || 20;
const CHAR_LIMIT = parseInt(process.env.GEMINI_CHAR_LIMIT, 10) || 15000;
const MAX_RETRIES = 3;
const DEFAULT_RETRY_MS = 52000;

function parseRetryDelayMs(err) {
  if (!err?.message) return DEFAULT_RETRY_MS;
  const match = err.message.match(/[Rr]etry in ([\d.]+)s?/);
  if (match) {
    const sec = parseFloat(match[1]);
    return Math.ceil((sec + 1) * 1000);
  }
  return DEFAULT_RETRY_MS;
}

function is429(err) {
  const msg = err?.message || '';
  return msg.includes('429') || err?.status === 429 || err?.code === 429;
}

async function generateContentWithRetry(model, fullPrompt) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await model.generateContent(fullPrompt);
    } catch (err) {
      lastErr = err;
      if (attempt === MAX_RETRIES || !is429(err)) throw err;
      const delayMs = parseRetryDelayMs(err);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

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
async function filterWithGemini(posts, userFilters) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set in .env');
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: MODEL });

  const fullPrompt = buildPrompt(posts, userFilters);
  if (fullPrompt.length <= CHAR_LIMIT && posts.length <= CHUNK_SIZE) {
    const response = await generateContentWithRetry(model, fullPrompt);
    const res = response.response;
    if (!res) {
      const reason = response.promptFeedback?.blockReason || response.candidates?.[0]?.finishReason || 'unknown';
      throw new Error(`Gemini no response: ${reason}. Check API key, quota, or content filters.`);
    }
    const text = res.text?.() || '[]';
    return parseJsonArray(text);
  }

  const chunks = chunkPosts(posts, CHUNK_SIZE);
  const allMatches = [];
  for (const chunk of chunks) {
    const prompt = buildPrompt(chunk, userFilters);
    const response = await generateContentWithRetry(model, prompt);
    const res = response.response;
    if (!res) {
      const reason = response.promptFeedback?.blockReason || response.candidates?.[0]?.finishReason || 'unknown';
      throw new Error(`Gemini no response (chunk): ${reason}. Check API key, quota, or content filters.`);
    }
    const text = res.text?.() || '[]';
    const matches = parseJsonArray(text);
    allMatches.push(...matches);
  }
  return allMatches;
}

module.exports = { filterWithGemini };
