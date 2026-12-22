import { describe, expect, it } from "vitest";

import { decodeHtmlEntities } from "./html-entities";

describe("decodeHtmlEntities", () => {
  it("decodes named and numeric entities once", () => {
    expect(
      decodeHtmlEntities("shouldn&#8217;t fear &amp; love &#x2014; now"),
    ).toBe("shouldn’t fear & love — now");
    expect(decodeHtmlEntities("&amp;amp; stays &amp;amp;")).toBe(
      "&amp; stays &amp;",
    );
    expect(decodeHtmlEntities("unknown &bogus; stays")).toBe(
      "unknown &bogus; stays",
    );
  });
});
