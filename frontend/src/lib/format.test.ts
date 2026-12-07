import { describe, expect, it } from "vitest";
import { detectKind, formatPercent, formatPrice, formatSigned, shortAddress, timeAgo, toNumber } from "./format";

describe("detectKind", () => {
  it("recognises bitcoin addresses", () => {
    expect(detectKind("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe("btc");
    expect(detectKind("bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97")).toBe("btc");
  });

  it("recognises ethereum addresses", () => {
    expect(detectKind("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toBe("evm");
  });

  it("rejects everything else", () => {
    expect(detectKind("hello")).toBeNull();
    expect(detectKind("0x123")).toBeNull();
    expect(detectKind("")).toBeNull();
  });

  it("ignores surrounding whitespace", () => {
    expect(detectKind("  0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 ")).toBe("evm");
  });
});

describe("formatting", () => {
  it("formats prices and percents", () => {
    expect(formatPrice("46102.805")).toBe("46,102.81");
    expect(formatPercent("1.234")).toBe("+1.23%");
    expect(formatPercent("-0.5")).toBe("-0.50%");
    expect(formatPercent("3", false)).toBe("3.00%");
  });

  it("formats signed money", () => {
    expect(formatSigned("12.5")).toBe("+$12.50");
    expect(formatSigned("-3")).toBe("-$3.00");
    expect(formatSigned("0")).toBe("$0.00");
  });

  it("shortens addresses", () => {
    expect(shortAddress("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe("1A1zP1…fNa".replace("fNa", "vfNa"));
    expect(shortAddress("short")).toBe("short");
  });

  it("converts safely to numbers", () => {
    expect(toNumber(null)).toBe(0);
    expect(toNumber("abc")).toBe(0);
    expect(toNumber("1.5")).toBe(1.5);
  });

  it("describes elapsed time", () => {
    const now = Date.parse("2026-01-01T12:00:00Z");
    expect(timeAgo("2026-01-01T11:59:50Z", now)).toBe("just now");
    expect(timeAgo("2026-01-01T11:30:00Z", now)).toBe("30 min ago");
    expect(timeAgo("2026-01-01T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo(null, now)).toBe("never");
  });
});
