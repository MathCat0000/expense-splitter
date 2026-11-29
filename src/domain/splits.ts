import Big from "big.js";
import type { ExpenseShare, MemberId, MinorUnits } from "./types";
import type {
  ExactSplitEntry,
  PercentageSplitEntry,
  SharesSplitEntry,
} from "./types";

type WeightedEntry = {
  memberId: MemberId;
  weight: Big;
};

function assertPositiveTotal(totalMinor: MinorUnits): void {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new Error("Split total must be a positive safe integer");
  }
}

function assertUniqueEntries(
  entries: readonly { memberId: MemberId }[],
): void {
  if (entries.length === 0) {
    throw new Error("At least one participant is required");
  }

  if (new Set(entries.map((entry) => entry.memberId)).size !== entries.length) {
    throw new Error("Participants must be unique");
  }
}

function toSafeMinorUnits(value: Big): MinorUnits {
  const minorUnits = Number(value.toString());

  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) {
    throw new RangeError("Split share exceeds the safe integer range");
  }

  return minorUnits;
}

function reconcileRoundedShares(
  totalMinor: MinorUnits,
  weightedEntries: readonly WeightedEntry[],
): ExpenseShare[] {
  const roundedShares = weightedEntries.map((entry) =>
    entry.weight.round(0, Big.roundHalfUp),
  );
  const roundedTotal = roundedShares.reduce(
    (sum, share) => sum.plus(share),
    new Big(0),
  );
  const delta = new Big(totalMinor).minus(roundedTotal);

  let remaining = Number(delta.abs().toString());
  const direction = delta.gte(0) ? 1 : -1;

  while (remaining > 0) {
    let changed = false;

    for (let index = 0; index < roundedShares.length; index += 1) {
      if (remaining === 0) {
        break;
      }

      // A zero-weight entry must remain at zero after reconciliation.
      if (weightedEntries[index].weight.eq(0)) {
        continue;
      }

      if (direction < 0 && roundedShares[index].eq(0)) {
        continue;
      }

      roundedShares[index] = roundedShares[index].plus(direction);
      remaining -= 1;
      changed = true;
    }

    if (!changed) {
      throw new Error("Unable to reconcile split shares");
    }
  }

  return weightedEntries.map((entry, index) => ({
    memberId: entry.memberId,
    owedAmountMinor: toSafeMinorUnits(roundedShares[index]),
  }));
}

export function splitEqually(
  totalMinor: MinorUnits,
  participantIds: readonly MemberId[],
): ExpenseShare[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 1) {
    throw new Error("Split total must be a positive safe integer");
  }

  if (participantIds.length === 0) {
    throw new Error("At least one participant is required");
  }

  if (new Set(participantIds).size !== participantIds.length) {
    throw new Error("Participants must be unique");
  }

  const baseShare = Math.floor(totalMinor / participantIds.length);
  const remainder = totalMinor % participantIds.length;

  return participantIds.map((memberId, index) => ({
    memberId,
    owedAmountMinor: baseShare + (index < remainder ? 1 : 0),
  }));
}

export function splitExactly(
  totalMinor: MinorUnits,
  entries: readonly ExactSplitEntry[],
): ExpenseShare[] {
  assertPositiveTotal(totalMinor);
  assertUniqueEntries(entries);

  const assignedTotal = entries.reduce(
    (sum, entry) => {
      if (!Number.isSafeInteger(entry.amountMinor) || entry.amountMinor < 0) {
        throw new Error("Exact split amounts must be non-negative safe integers");
      }

      return sum.plus(entry.amountMinor);
    },
    new Big(0),
  );

  if (!assignedTotal.eq(totalMinor)) {
    throw new Error("Exact split amounts must equal the total");
  }

  return entries.map((entry) => ({
    memberId: entry.memberId,
    owedAmountMinor: entry.amountMinor,
  }));
}

function parseNonNegativeDecimal(value: string): Big {
  let decimal: Big;

  try {
    decimal = new Big(value);
  } catch {
    throw new Error("Split weights must be valid decimal values");
  }

  if (decimal.lt(0)) {
    throw new Error("Split weights cannot be negative");
  }

  return decimal;
}

export function splitByPercentage(
  totalMinor: MinorUnits,
  entries: readonly PercentageSplitEntry[],
): ExpenseShare[] {
  assertPositiveTotal(totalMinor);
  assertUniqueEntries(entries);

  const percentages = entries.map((entry) => ({
    memberId: entry.memberId,
    weight: parseNonNegativeDecimal(entry.percentage),
  }));
  const percentageTotal = percentages.reduce(
    (sum, entry) => sum.plus(entry.weight),
    new Big(0),
  );

  if (!percentageTotal.eq(100)) {
    throw new Error("Percentages must equal 100");
  }

  return reconcileRoundedShares(
    totalMinor,
    percentages.map((entry) => ({
      memberId: entry.memberId,
      weight: new Big(totalMinor).times(entry.weight).div(100),
    })),
  );
}

export function splitByShares(
  totalMinor: MinorUnits,
  entries: readonly SharesSplitEntry[],
): ExpenseShare[] {
  assertPositiveTotal(totalMinor);
  assertUniqueEntries(entries);

  const shares = entries.map((entry) => {
    if (!Number.isFinite(entry.shares) || entry.shares < 0) {
      throw new Error("Shares must be finite and non-negative");
    }

    return {
      memberId: entry.memberId,
      weight: new Big(entry.shares),
    };
  });
  const sharesTotal = shares.reduce(
    (sum, entry) => sum.plus(entry.weight),
    new Big(0),
  );

  if (sharesTotal.eq(0)) {
    throw new Error("Shares total must be positive");
  }

  return reconcileRoundedShares(
    totalMinor,
    shares.map((entry) => ({
      memberId: entry.memberId,
      weight: new Big(totalMinor).times(entry.weight).div(sharesTotal),
    })),
  );
}
