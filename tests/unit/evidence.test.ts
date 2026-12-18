import { describe, expect, it } from "vitest";
import { findQuote } from "@/lib/rules/evidence";

const source = "Led a team of  12 at “FreshMart”.\nCut stock loss by 18% – in one year.";

describe("findQuote", () => {
  it("returns the source's own words, ignoring case, spacing and quote style", () => {
    expect(findQuote(source, 'led a team of 12 at "FreshMart"')).toBe("Led a team of  12 at “FreshMart”");
    expect(findQuote(source, "stock loss by 18% - in one year")).toBe("stock loss by 18% – in one year");
  });
  it("accepts a quote that runs over a line break", () => {
    expect(findQuote(source, "“FreshMart”. Cut stock")).toBe("“FreshMart”.\nCut stock");
  });
  it.each([
    ["an invented quote", "Led a team of 50"],
    ["a paraphrase", "Managed twelve people"],
    ["an empty quote", "  "],
    ["something too short to prove anything", "a"],
  ])("refuses %s", (_, quote) => expect(findQuote(source, quote)).toBeNull());
  it("refuses a quote that is only a redaction mark", () => expect(findQuote("Name [removed]", "[removed]")).toBeNull());
});
