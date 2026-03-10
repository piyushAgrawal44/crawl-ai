module.exports = {
  search: {
    query: process.env.DEFAULT_SEARCH_QUERY || 'React Developer hiring',
    datePosted: 'past-24h',
    sortBy: 'date',
    maxPostsPerRun: 50,
  },
  aiFilters: {
    role: 'React Developer',
    minYOE: 2,
    maxYOE: 4,
    jobType: 'full-time',
    location: 'Remote',
    customKeywords: ['hiring', 'urgent', 'immediate'],
  },
  output: {
    printToConsole: true,
    saveToCSV: false,
    csvPath: './data/results.csv',
  },
  // Optional: skip runs during high-traffic window (e.g. 9-10 AM local)
  skipPeakHour: {
    enabled: false,
    startHour: 9,
    endHour: 10,
  },
};
