/**
 * Build the AI filter prompt from posts and user filters.
 * @param {object[]} posts - Parsed post objects
 * @param {object} userFilters - { role, minYOE, maxYOE, jobType?, location?, companySize?, customKeywords? }
 * @returns {string}
 */
function buildPrompt(posts, userFilters) {
  const {
    role = 'Developer',
    minYOE = 0,
    maxYOE = 10,
    jobType = '',
    location = '',
    companySize = '',
    customKeywords = [],
  } = userFilters;

  const criteria = [
    `Role: ${role}`,
    `Experience: ${minYOE} to ${maxYOE} years`,
  ];
  if (jobType) criteria.push(`Job Type: ${jobType}`);
  if (location) criteria.push(`Location: ${location}`);
  if (companySize) criteria.push(`Company Size: ${companySize}`);
  if (Array.isArray(customKeywords) && customKeywords.length) {
    criteria.push(`Must contain at least one of these keywords: ${customKeywords.join(', ')}`);
  }

  // TODO: Move this static criteria to a separate file or take from props.
  criteria.push(`If job post is from Indore, Mohali, Chandigarh, Ahemdabad, Surat, Bhopal, Jaipur, Lucknow, then post should be filtered out because these companies offer very less salary.`)
  criteria.push(`If job post is not having any of the following details: company details, email id or contact number, then 9 out 10 times it is a fake post and should be filtered out.`)

  const postsJson = JSON.stringify(posts, null, 0);

  return `You are a job post filter assistant.

Below is a list of LinkedIn posts in JSON format:
${postsJson}

Filter and return ONLY the posts that match ALL of the following criteria:
${criteria.map((c) => `- ${c}`).join('\n')}

For each matching post, return a JSON array with:
[
  {
    "postId": "...",
    "authorName": "...",
    "postSummary": "One sentence summary of the post. Example: 'Hiring React Developer with 2+ YOE for a remote full-time role.'",
    "postTime": "...",
    "postUrl": "...",
    "matchReason": "Why this post matches the criteria"
  }
]

Always return ONLY the JSON array. No explanation, no markdown, no error messages, no code fence.
`;
}

/**
 * Split posts into chunks of maxSize for token limits.
 * @param {object[]} posts
 * @param {number} maxSize
 * @returns {object[][]}
 */
function chunkPosts(posts, maxSize = 20) {
  const chunks = [];
  for (let i = 0; i < posts.length; i += maxSize) {
    chunks.push(posts.slice(i, i + maxSize));
  }
  return chunks;
}

module.exports = { buildPrompt, chunkPosts };
