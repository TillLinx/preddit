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
  ai: /\b(ai|artificial intelligence|machine learning|llm|gpt|ai model|language model|agentic|openai|anthropic|claude|gemini|deepseek|grok|mistral|llama|qwen|kimi|copilot|codex|bedrock)\b/,
  operator:
    /\b(startup|startups|founder|founders|entrepreneur|saas|bootstrapp(?:ed|ing)?|venture)\b/,
  launch:
    /\b(launch|launching|released|release|shipping|show hn|beta|waitlist|product hunt)\b/,
  market:
    /\b(customer|customers|user research|user feedback|pricing|revenue|sales|churn|retention|distribution|growth|market|demand)\b/,
  funding:
    /\b(funding|fundraising|raised|raise|seed round|series [a-e]|valuation|investor|venture capital)\b/,
  pain: /\b(pain point|painful|struggle|struggling|friction|bottleneck|tedious|headache|manual(?:ly)?|inefficient)\b/,
};

const GENERIC_PATTERN = /\b(product|build|building|maker|users?)\b/;

/** URLs are not signal text: an `openai` path segment is not an AI product. */
export const stripUrls = (text: string): string => text.replace(/https?:\/\/\S+/g, " ");

export const signalText = (post: { title: string; body: string }): string =>
  `${stripUrls(post.title)}\n${stripUrls(post.body)}`;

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

/** Commercial signals that stand on their own without an AI mention. */
export const coreOperatorSignalSum = (text: string): number => {
  const scores = signalScores(text);
  return scores.operator + scores.launch + scores.market + scores.funding;
};
