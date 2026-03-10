require('dotenv').config();
const { startScheduler, runOneCycle } = require('./src/scheduler/cron');
const config = require('./src/config/filters');
const { logger } = require('./src/utils/logger');
const provider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
const cronMinutes = process.env.CRON_INTERVAL_MINUTES || '2';
const query = config.search?.query || process.env.DEFAULT_SEARCH_QUERY || 'React Developer hiring';

const line = (text) => `║  ${text.padEnd(52)}║`;
console.log(`
╔══════════════════════════════════════════════════════════╗
║  LinkedIn Job Post Scraper                                ║
${line('AI Provider: ' + provider)}
${line('Cron: every ' + cronMinutes + ' min')}
${line('Search: ' + (query.length > 40 ? query.slice(0, 37) + '…' : query))}
╚══════════════════════════════════════════════════════════╝
`);

startScheduler(logger);

runOneCycle(logger)
  .then(() => {})
  .catch((err) => {
    logger.error('Initial run failed', { message: err.message });
    console.error('Initial run failed:', err.message);
  });
