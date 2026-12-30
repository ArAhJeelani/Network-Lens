export const defaults = {
  duplicateMs: 5000,
  moderate: 500,
  slow: 1000,
  verySlow: 3000,
  minSamples: 12,
  iqrFactor: 1.5,
  criticalServerErrors: 3,
  minPollingSamples: 4,
  minPollingGapMs: 100,
  pollingTolerance: 0.1,
  sizes: {
    JavaScript: 250000,
    CSS: 100000,
    Image: 500000,
    Font: 150000,
    JSON: 500000,
    HTML: 200000,
    Other: 1000000,
  },
  windows: [
    { count: 5, ms: 2000 },
    { count: 10, ms: 5000 },
    { count: 30, ms: 30000 },
  ],
};
export type Config = typeof defaults;
