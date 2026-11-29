import { describe, expect, it } from "vitest";
import type { Money } from "./types";
import { convertMoney } from "./currency";

describe("currency conversion", () => {
  it("converts between currencies using major-unit rates", () => {
    const amount: Money = { amountMinor: 1000, currency: "JPY" };

    expect(convertMoney(amount, "USD", "0.0065")).toEqual({
      amountMinor: 650,
      currency: "USD",
    });
  });

  it("accounts for the source and target minor-unit factors", () => {
    const amount: Money = { amountMinor: 10000, currency: "USD" };

    expect(convertMoney(amount, "EUR", "0.92")).toEqual({
      amountMinor: 9200,
      currency: "EUR",
    });
  });

  it("rounds the target minor units with half-up rounding", () => {
    const amount: Money = { amountMinor: 1, currency: "JPY" };

    expect(convertMoney(amount, "USD", "0.0065")).toEqual({
      amountMinor: 1,
      currency: "USD",
    });
  });

  it("treats conversion to the same currency as an identity operation", () => {
    const amount: Money = { amountMinor: 1234, currency: "EUR" };

    expect(convertMoney(amount, "EUR", "0")).toEqual(amount);
  });

  it("rejects invalid rates for actual conversions", () => {
    const amount: Money = { amountMinor: 100, currency: "USD" };

    expect(() => convertMoney(amount, "EUR", "0")).toThrow();
    expect(() => convertMoney(amount, "EUR", "-1.2")).toThrow();
    expect(() => convertMoney(amount, "EUR", "not-a-rate")).toThrow();
  });
});
