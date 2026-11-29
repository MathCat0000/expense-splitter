import { describe, expect, it } from "vitest";
import type { ExpenseShare, MemberId, Money } from "./types";
import { convertExpenseShares } from "./currency";

const alice = "member-alice" as MemberId;
const bob = "member-bob" as MemberId;
const carol = "member-carol" as MemberId;

describe("multi-currency split conversion", () => {
  it("reconciles converted shares with the converted total", () => {
    const total: Money = { amountMinor: 1000, currency: "JPY" };
    const shares: ExpenseShare[] = [
      { memberId: alice, owedAmountMinor: 334 },
      { memberId: bob, owedAmountMinor: 333 },
      { memberId: carol, owedAmountMinor: 333 },
    ];

    expect(convertExpenseShares(total, shares, "USD", "0.0065")).toEqual({
      total: { amountMinor: 650, currency: "USD" },
      shares: [
        { memberId: alice, owedAmountMinor: 218 },
        { memberId: bob, owedAmountMinor: 216 },
        { memberId: carol, owedAmountMinor: 216 },
      ],
    });
  });

  it("removes a negative delta without creating negative shares", () => {
    const total: Money = { amountMinor: 1000, currency: "JPY" };
    const shares: ExpenseShare[] = [
      { memberId: alice, owedAmountMinor: 333 },
      { memberId: bob, owedAmountMinor: 333 },
      { memberId: carol, owedAmountMinor: 334 },
    ];

    expect(convertExpenseShares(total, shares, "USD", "0.005")).toEqual({
      total: { amountMinor: 500, currency: "USD" },
      shares: [
        { memberId: alice, owedAmountMinor: 166 },
        { memberId: bob, owedAmountMinor: 167 },
        { memberId: carol, owedAmountMinor: 167 },
      ],
    });
  });

  it("preserves the original split when source and target currencies match", () => {
    const total: Money = { amountMinor: 1000, currency: "EUR" };
    const shares: ExpenseShare[] = [
      { memberId: alice, owedAmountMinor: 600 },
      { memberId: bob, owedAmountMinor: 400 },
    ];

    expect(convertExpenseShares(total, shares, "EUR", "0")).toEqual({
      total,
      shares,
    });
  });

  it("rejects shares whose source total is inconsistent", () => {
    const total: Money = { amountMinor: 1000, currency: "JPY" };
    const shares: ExpenseShare[] = [
      { memberId: alice, owedAmountMinor: 600 },
      { memberId: bob, owedAmountMinor: 300 },
    ];

    expect(() =>
      convertExpenseShares(total, shares, "USD", "0.0065"),
    ).toThrow();
  });
});
