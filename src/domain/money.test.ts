import { describe, expect, it } from "vitest";
import { fromMinor, normalizeAmountInput, toMinor } from "./money";

describe("money representation", () => {
  it("converts decimal input to minor units without floating-point arithmetic", () => {
    expect(toMinor("10.25", "USD")).toBe(1025);
    expect(toMinor("4850", "JPY")).toBe(4850);
  });

  it("normalizes extra decimal places with half-up rounding", () => {
    expect(normalizeAmountInput("1.005", "USD")).toEqual({
      amountMinor: 101,
      currency: "USD",
    });
  });

  it("rejects an amount that becomes zero after normalization", () => {
    expect(() => normalizeAmountInput("0.004", "USD")).toThrow();
    expect(() => normalizeAmountInput("0", "JPY")).toThrow();
  });

  it("rejects negative and non-numeric input", () => {
    expect(() => normalizeAmountInput("-1.00", "USD")).toThrow();
    expect(() => normalizeAmountInput("not-a-number", "USD")).toThrow();
  });

  it("rejects minor-unit values outside the safe integer range", () => {
    expect(() => toMinor("90071992547409.92", "USD")).toThrow();
  });

  it("converts minor units back to a currency string", () => {
    expect(fromMinor(1025, "USD")).toBe("10.25");
    expect(fromMinor(4850, "JPY")).toBe("4850");
  });
});
