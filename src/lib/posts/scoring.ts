/**
 * Shared signal-detection patterns for startup / AI content scoring.
 *
 * Both `feed/collection` (cross-source selection) and `hacker-news/provider`
 * (HN-specific ranking) import from here to keep pattern drift impossible.
 */

export const SIGNAL_CATEGORIES = [
  "ai",
  "operator",
  "launch",
  "market",
  "funding",
  "pain",
] as const;

export type SignalCategory = (typeof SIGNAL_CATEGORIES)[number];

const PATTERNS: Record<SignalCategory, RegExp> = {
  ai: /\b(ai|artificial intelligence|machine learning|llm|gpt|ai model|language model|agentic|openai|anthropic)\b/,
  operator:
    /\b(startup|startups|founder|founders|entrepreneur|saas|bootstrapp(?:ed|ing)?|venture)\b/,
  launch:
    /\b(launch|launching|released|release|shipping|show hn|beta|waitlist|product hunt)\b/,
  market:
    /\b(customer|customers|user research|user feedback|pricing|revenue|sales|churn|retention|distribution|growth|market|demand)\b/,
  funding:
    /\b(funding|fundraising|raised|raise|seed round|series [a-e]|valuation|investor|venture capital)\b/,
  pain: /\b(problem|pain point|struggle|friction|need|workflow)\b/,
};

const GENERIC_PATTERN = /\b(product|build|building|maker|users?)\b/;

/** Returns `{ category: score }` with 0 for unmatched categories. */
export const signalScores = (
  text: string,
): Record<SignalCategory, number> => {
  const lower = text.toLowerCase();
  return {
    ai: PATTERNS.ai.test(lower) ? 6 : 0,
    operator: PATTERNS.operator.test(lower) ? 5 : 0,
    launch: PATTERNS.launch.test(lower) ? 5 : 0,
    market: PATTERNS.market.test(lower) ? 6 : 0,
    funding: PATTERNS.funding.test(lower) ? 6 : 0,
    pain: PATTERNS.pain.test(lower) ? 4 : 0,
  };
};

/** Sum of all matched signal scores. */
export const totalSignalScore = (text: string): number =>
  Object.values(signalScores(text)).reduce((sum, value) => sum + value, 0);

export const hasGenericSignal = (text: string): boolean =>
  GENERIC_PATTERN.test(text.toLowerCase());

/** Operator-side signals (everything except AI and generic). */
export const operatorSignalSum = (text: string): number => {
  const scores = signalScores(text);
  return scores.operator + scores.launch + scores.market + scores.funding + scores.pain;
};
