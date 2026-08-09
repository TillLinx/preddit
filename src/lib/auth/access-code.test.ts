import { describe, expect, it } from "vitest";

import { matchesAccessCode } from "./access-code";

describe("matchesAccessCode", () => {
  it("accepts an exact access code", () => {
    expect(matchesAccessCode("private-code", "private-code")).toBe(true);
  });

  it("rejects different values and lengths", () => {
    expect(matchesAccessCode("private-codf", "private-code")).toBe(false);
    expect(matchesAccessCode("short", "private-code")).toBe(false);
  });
});
