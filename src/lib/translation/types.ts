export const translationCategories = [
  "startup_idea",
  "pain_point",
  "ai_trend",
  "product_launch",
  "case_study",
  "discussion",
  "other",
] as const;

export type TranslationCategory = (typeof translationCategories)[number];

export const categoryLabels: Record<TranslationCategory, string> = {
  startup_idea: "创业机会",
  pain_point: "用户痛点",
  ai_trend: "AI 趋势",
  product_launch: "产品发布",
  case_study: "案例",
  discussion: "讨论",
  other: "其他",
};

export const signalLevels = ["strong", "watch", "context"] as const;

export type SignalLevel = (typeof signalLevels)[number];

export interface PostTranslation {
  redditId: string;
  titleZh: string;
  bodyZh: string;
  summaryZh: string;
  ideaSignalZh: string;
  evidenceZh?: string;
  signalLevel?: SignalLevel;
  category: TranslationCategory;
}

export interface FeedBriefing {
  titleZh: string;
  summaryZh: string;
}

export interface TranslationResult {
  briefing: FeedBriefing;
  translations: PostTranslation[];
}

export interface Translator {
  translate(
    posts: import("../reddit/types").RedditPost[],
    reusableTranslations?: PostTranslation[],
  ): Promise<TranslationResult>;
}
