import { describe, expect, it } from "vitest";
import type {
  ExactSplitEntry,
  MemberId,
  PercentageSplitEntry,
  SharesSplitEntry,
} from "./types";
import {
  splitByPercentage,
  splitByShares,
  splitExactly,
} from "./splits";

const alice = "member-alice" as MemberId;
const bob = "member-bob" as MemberId;
const carol = "member-carol" as MemberId;

describe("exact split", () => {
  it("accepts non-negative exact amounts that sum to the total", () => {
    const entries: ExactSplitEntry[] = [
      { memberId: alice, amountMinor: 400 },
      { memberId: bob, amountMinor: 600 },
    ];

    expect(splitExactly(1000, entries)).toEqual([
      { memberId: alice, owedAmountMinor: 400 },
      { memberId: bob, owedAmountMinor: 600 },
    ]);
  });

  it("allows a zero exact amount but rejects an invalid total", () => {
    const entries: ExactSplitEntry[] = [
      { memberId: alice, amountMinor: 0 },
      { memberId: bob, amountMinor: 1000 },
    ];

    expect(splitExactly(1000, entries)[0].owedAmountMinor).toBe(0);
    expect(() => splitExactly(999, entries)).toThrow();
  });
});

describe("percentage split", () => {
  it("converts percentages into final minor-unit shares", () => {
    const entries: PercentageSplitEntry[] = [
      { memberId: alice, percentage: "50" },
      { memberId: bob, percentage: "30" },
      { memberId: carol, percentage: "20" },
    ];

    expect(splitByPercentage(1000, entries)).toEqual([
      { memberId: alice, owedAmountMinor: 500 },
      { memberId: bob, owedAmountMinor: 300 },
      { memberId: carol, owedAmountMinor: 200 },
    ]);
  });

  it("reconciles rounded percentages using entry order", () => {
    const entries: PercentageSplitEntry[] = [
      { memberId: alice, percentage: "33.3" },
      { memberId: bob, percentage: "33.3" },
      { memberId: carol, percentage: "33.4" },
    ];

    expect(splitByPercentage(100, entries)).toEqual([
      { memberId: alice, owedAmountMinor: 34 },
      { memberId: bob, owedAmountMinor: 33 },
      { memberId: carol, owedAmountMinor: 33 },
    ]);
  });

  it("requires non-negative percentages whose sum is 100", () => {
    expect(() =>
      splitByPercentage(100, [
        { memberId: alice, percentage: "60" },
        { memberId: bob, percentage: "30" },
      ]),
    ).toThrow();

    expect(() =>
      splitByPercentage(100, [
        { memberId: alice, percentage: "-10" },
        { memberId: bob, percentage: "110" },
      ]),
    ).toThrow();
  });
});

describe("shares split", () => {
  it("converts relative shares into final minor-unit shares", () => {
    const entries: SharesSplitEntry[] = [
      { memberId: alice, shares: 2 },
      { memberId: bob, shares: 1 },
    ];

    expect(splitByShares(100, entries)).toEqual([
      { memberId: alice, owedAmountMinor: 67 },
      { memberId: bob, owedAmountMinor: 33 },
    ]);
  });

  it("keeps a zero-share participant in the canonical result", () => {
    const entries: SharesSplitEntry[] = [
      { memberId: alice, shares: 0 },
      { memberId: bob, shares: 1 },
    ];

    expect(splitByShares(100, entries)).toEqual([
      { memberId: alice, owedAmountMinor: 0 },
      { memberId: bob, owedAmountMinor: 100 },
    ]);
  });

  it("requires non-negative shares whose sum is positive", () => {
    expect(() =>
      splitByShares(100, [
        { memberId: alice, shares: 0 },
        { memberId: bob, shares: 0 },
      ]),
    ).toThrow();

    expect(() =>
      splitByShares(100, [
        { memberId: alice, shares: -1 },
        { memberId: bob, shares: 2 },
      ]),
    ).toThrow();
  });
});
