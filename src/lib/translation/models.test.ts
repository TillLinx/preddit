import { describe, expect, it } from "vitest";

import { DEFAULT_DASHSCOPE_MODEL } from "../feed/cache-protocol";
import { isSupportedModel, MODEL_OPTIONS, resolveModel } from "./models";

describe("model selection", () => {
  it("lists the supported chat models with the default first", () => {
    expect(MODEL_OPTIONS[0]).toBe(DEFAULT_DASHSCOPE_MODEL);
    expect(MODEL_OPTIONS).toContain("qwen4-max");
    expect(MODEL_OPTIONS).toContain("glm-5.4");
    expect(MODEL_OPTIONS).toContain("kimi-k3.1-pro");
    expect(MODEL_OPTIONS).not.toContain("decision-model");
  });

  it("keeps the small thinking-only model last as a last-resort option", () => {
    expect(MODEL_OPTIONS[MODEL_OPTIONS.length - 1]).toBe("qwen4-35b-a3b");
  });

  it("accepts whitelisted models and falls back to the configured default", () => {
    expect(isSupportedModel("kimi-k3.1-pro")).toBe(true);
    expect(isSupportedModel("decision-model")).toBe(false);
    expect(isSupportedModel(undefined)).toBe(false);
    expect(resolveModel("qwen4-max")).toBe("qwen4-max");
    expect(resolveModel("unknown-model")).toBe(DEFAULT_DASHSCOPE_MODEL);
    expect(resolveModel("unknown-model", "deepseek-v4.1-flash-1017")).toBe(
      "deepseek-v4.1-flash-1017",
    );
    expect(resolveModel(undefined, "  ")).toBe(DEFAULT_DASHSCOPE_MODEL);
  });
});
