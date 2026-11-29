import { describe, expect, it } from "vitest";
import type {
  Expense,
  Group,
  MemberId,
  Settlement,
} from "./types";
import { calculateBalances, suggestSettlements } from "./balances";

const alice = "member-alice" as MemberId;
const bob = "member-bob" as MemberId;
const carol = "member-carol" as MemberId;

function createGroup(
  expenses: Expense[] = [],
  settlements: Settlement[] = [],
): Group {
  return {
    id: "group-test",
    name: "Test group",
    description: "",
    referenceCurrency: "USD",
    createdAt: "2026-10-10T00:00:00.000Z",
    ownerId: "local-user",
    members: [
      { id: alice, name: "Alice", avatarColor: "#000", archived: false },
      { id: bob, name: "Bob", avatarColor: "#111", archived: false },
      { id: carol, name: "Carol", avatarColor: "#222", archived: false },
    ],
    categories: [],
    expenses,
    settlements,
    recurringTemplates: [],
    recurrenceOccurrences: [],
    activity: [],
  };
}

function createExpense(
  amountMinor: number,
  paidBy: MemberId,
  shares: Expense["shares"],
  currency: Expense["amount"]["currency"] = "USD",
  rate = "1",
): Expense {
  return {
    id: `expense-${amountMinor}-${paidBy}`,
    description: "Test expense",
    amount: { amountMinor, currency },
    occurredAt: "2026-10-10T12:00:00.000Z",
    createdAt: "2026-10-10T12:00:00.000Z",
    paidBy,
    shares,
    split: {
      type: "exact",
      entries: shares.map((share) => ({
        memberId: share.memberId,
        amountMinor: share.owedAmountMinor,
      })),
    },
    categoryId: "category-test",
    exchangeRate: {
      baseCurrency: currency,
      quoteCurrency: "USD",
      value: rate,
      capturedAt: "2026-10-10T00:00:00.000Z",
      source: "seed",
    },
  };
}

function createSettlement(
  from: MemberId,
  to: MemberId,
  amountMinor: number,
): Settlement {
  return {
    id: `settlement-${from}-${to}-${amountMinor}`,
    from,
    to,
    amount: { amountMinor, currency: "USD" },
    occurredAt: "2026-10-10T13:00:00.000Z",
    createdAt: "2026-10-10T13:00:00.000Z",
    exchangeRate: {
      baseCurrency: "USD",
      quoteCurrency: "USD",
      value: "1",
      capturedAt: "2026-10-10T00:00:00.000Z",
      source: "seed",
    },
  };
}

describe("balance calculation", () => {
  it("combines expense contributions and settlements", () => {
    const group = createGroup(
      [
        createExpense(1000, alice, [
          { memberId: alice, owedAmountMinor: 400 },
          { memberId: bob, owedAmountMinor: 600 },
        ]),
      ],
      [createSettlement(bob, alice, 200)],
    );

    expect(calculateBalances(group)).toEqual([
      { memberId: alice, amountMinor: 400 },
      { memberId: bob, amountMinor: -400 },
      { memberId: carol, amountMinor: 0 },
    ]);
  });

  it("uses reconciled converted shares for multi-currency expenses", () => {
    const group = createGroup([
      createExpense(
        1000,
        alice,
        [
          { memberId: alice, owedAmountMinor: 334 },
          { memberId: bob, owedAmountMinor: 333 },
          { memberId: carol, owedAmountMinor: 333 },
        ],
        "JPY",
        "0.0065",
      ),
    ]);

    expect(calculateBalances(group)).toEqual([
      { memberId: alice, amountMinor: 432 },
      { memberId: bob, amountMinor: -216 },
      { memberId: carol, amountMinor: -216 },
    ]);
  });
});

describe("settlement suggestions", () => {
  it("pairs stable-order debtors and creditors greedily", () => {
    expect(
      suggestSettlements([
        { memberId: alice, amountMinor: 400 },
        { memberId: bob, amountMinor: -250 },
        { memberId: carol, amountMinor: -150 },
      ]),
    ).toEqual([
      { from: bob, to: alice, amountMinor: 250 },
      { from: carol, to: alice, amountMinor: 150 },
    ]);
  });

  it("splits a debtor across creditors when necessary", () => {
    expect(
      suggestSettlements([
        { memberId: alice, amountMinor: 250 },
        { memberId: bob, amountMinor: 150 },
        { memberId: carol, amountMinor: -400 },
      ]),
    ).toEqual([
      { from: carol, to: alice, amountMinor: 250 },
      { from: carol, to: bob, amountMinor: 150 },
    ]);
  });
});
