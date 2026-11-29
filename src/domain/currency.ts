import Big from "big.js";
import { minorDigits } from "./money";
import type {
  CurrencyCode,
  ExpenseShare,
  Money,
  MinorUnits,
} from "./types";

function assertValidMinorUnits(amountMinor: MinorUnits): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("Money must contain non-negative safe integer units");
  }
}

function parsePositiveRate(rawRate: string): Big {
  let rate: Big;

  try {
    rate = new Big(rawRate);
  } catch {
    throw new Error("Exchange rate must be a valid decimal value");
  }

  if (rate.lte(0)) {
    throw new Error("Exchange rate must be positive");
  }

  return rate;
}

function toSafeMinorUnits(value: Big): MinorUnits {
  const amountMinor = Number(value.toString());

  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("Converted amount exceeds the safe integer range");
  }

  return amountMinor;
}

export function convertMoney(
  amount: Money,
  targetCurrency: CurrencyCode,
  rawRate: string,
): Money {
  assertValidMinorUnits(amount.amountMinor);

  const sourceDigits = minorDigits(amount.currency);
  const targetDigits = minorDigits(targetCurrency);

  if (amount.currency === targetCurrency) {
    return { amountMinor: amount.amountMinor, currency: targetCurrency };
  }

  const rate = parsePositiveRate(rawRate);
  const sourceFactor = new Big(10).pow(sourceDigits);
  const targetFactor = new Big(10).pow(targetDigits);
  const targetRawMinor = new Big(amount.amountMinor)
    .div(sourceFactor)
    .times(rate)
    .times(targetFactor);
  const targetMinor = targetRawMinor.round(0, Big.roundHalfUp);

  return {
    amountMinor: toSafeMinorUnits(targetMinor),
    currency: targetCurrency,
  };
}

export interface ConvertedExpenseShares {
  total: Money;
  shares: ExpenseShare[];
}

export function convertExpenseShares(
  total: Money,
  shares: readonly ExpenseShare[],
  targetCurrency: CurrencyCode,
  rawRate: string,
): ConvertedExpenseShares {
  if (shares.length === 0) {
    throw new Error("At least one expense share is required");
  }

  if (new Set(shares.map((share) => share.memberId)).size !== shares.length) {
    throw new Error("Expense share members must be unique");
  }

  const sourceSharesTotal = shares.reduce(
    (sum, share) => {
      assertValidMinorUnits(share.owedAmountMinor);
      return sum.plus(share.owedAmountMinor);
    },
    new Big(0),
  );

  if (!sourceSharesTotal.eq(total.amountMinor)) {
    throw new Error("Expense shares must equal the source total");
  }

  const convertedTotal = convertMoney(total, targetCurrency, rawRate);
  const convertedShares = shares.map((share) => ({
    memberId: share.memberId,
    owedAmountMinor: convertMoney(
      { amountMinor: share.owedAmountMinor, currency: total.currency },
      targetCurrency,
      rawRate,
    ).amountMinor,
  }));
  const convertedSharesTotal = convertedShares.reduce(
    (sum, share) => sum.plus(share.owedAmountMinor),
    new Big(0),
  );
  const delta = new Big(convertedTotal.amountMinor).minus(
    convertedSharesTotal,
  );

  let remaining = Number(delta.abs().toString());
  const direction = delta.gte(0) ? 1 : -1;

  while (remaining > 0) {
    let changed = false;

    for (const share of convertedShares) {
      if (remaining === 0) {
        break;
      }

      if (direction < 0 && share.owedAmountMinor === 0) {
        continue;
      }

      share.owedAmountMinor += direction;
      remaining -= 1;
      changed = true;
    }

    if (!changed) {
      throw new Error("Unable to reconcile converted expense shares");
    }
  }

  return { total: convertedTotal, shares: convertedShares };
}
