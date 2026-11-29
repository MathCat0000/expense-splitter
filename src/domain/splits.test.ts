import { describe, expect, it } from "vitest";
import type { MemberId } from "./types";
import { splitEqually } from "./splits";

const alice = "member-alice" as MemberId;
const bob = "member-bob" as MemberId;
const carol = "member-carol" as MemberId;

describe("equal split", () => {
  it("divides a total evenly when there is no remainder", () => {
    expect(splitEqually(1200, [alice, bob, carol])).toEqual([
      { memberId: alice, owedAmountMinor: 400 },
      { memberId: bob, owedAmountMinor: 400 },
      { memberId: carol, owedAmountMinor: 400 },
    ]);
  });

  it("assigns remainder units to the first participants in stable order", () => {
    expect(splitEqually(100, [alice, bob, carol])).toEqual([
      { memberId: alice, owedAmountMinor: 34 },
      { memberId: bob, owedAmountMinor: 33 },
      { memberId: carol, owedAmountMinor: 33 },
    ]);
  });

  it("uses whole units for currencies without fractional units", () => {
    expect(splitEqually(1, [alice, bob, carol])).toEqual([
      { memberId: alice, owedAmountMinor: 1 },
      { memberId: bob, owedAmountMinor: 0 },
      { memberId: carol, owedAmountMinor: 0 },
    ]);
  });

  it("preserves the total and keeps shares within one minor unit", () => {
    const shares = splitEqually(1001, [alice, bob, carol]);
    const amounts = shares.map((share) => share.owedAmountMinor);

    expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBe(1001);
    expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
  });

  it("rejects an empty or duplicated participant list", () => {
    expect(() => splitEqually(100, [])).toThrow();
    expect(() => splitEqually(100, [alice, alice])).toThrow();
  });
});
