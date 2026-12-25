import { DEFAULT_DASHSCOPE_MODEL } from "../feed/cache-protocol";

export const MODEL_OPTIONS = [
  "deepseek-v4.1-flash-1214",
  "deepseek-v4.1-flash-1017",
  "qwen4-max",
  "glm-5.4",
  "kimi-k3.1-pro",
  "qwen4-35b-a3b",
] as const;

export type ModelId = (typeof MODEL_OPTIONS)[number];

const MODEL_SET = new Set<string>(MODEL_OPTIONS);

export const isSupportedModel = (value: unknown): value is ModelId =>
  typeof value === "string" && MODEL_SET.has(value);

export const resolveModel = (requested: unknown, fallback?: string): string => {
  if (isSupportedModel(requested)) return requested;
  const preferred = fallback?.trim();
  return preferred || DEFAULT_DASHSCOPE_MODEL;
};
