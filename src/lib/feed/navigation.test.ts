import { describe, expect, it } from "vitest";

import { feedCategoryHref, parseFeedCategory } from "./navigation";

describe("feed category navigation", () => {
  it("restores a valid category from the URL", () => {
    expect(parseFeedCategory("discussion")).toBe("discussion");
    expect(parseFeedCategory("ai_trend")).toBe("ai_trend");
  });

  it("falls back to all for missing or unknown categories", () => {
    expect(parseFeedCategory(undefined)).toBe("all");
    expect(parseFeedCategory("unexpected")).toBe("all");
  });

  it("builds a history-restorable URL and keeps all as the clean home URL", () => {
    expect(feedCategoryHref("discussion")).toBe("/?category=discussion");
    expect(feedCategoryHref("all")).toBe("/");
  });
});
