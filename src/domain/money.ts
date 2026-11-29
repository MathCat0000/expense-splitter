import Big from "big.js";
import type { CurrencyCode, MinorUnits, Money } from "./types";

const MINOR_DIGITS: Record<CurrencyCode, number> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  CAD: 2,
  AUD: 2,
  CHF: 2,
  CNY: 2,
  INR: 2,
  MXN: 2,
};

type RawAmount = string | number;

export function minorDigits(currency: CurrencyCode): number {
  const digits = MINOR_DIGITS[currency];

  if (digits === undefined) {
    throw new Error(`Unsupported currency: ${currency}`);
  }

  return digits;
}

function parseNonNegativeDecimal(rawAmount: RawAmount): Big {
  const rawText = String(rawAmount).trim();

  if (rawText.length === 0) {
    throw new Error("Amount is required");
  }

  let value: Big;

  try {
    value = new Big(rawText);
  } catch {
    throw new Error("Amount must be a finite decimal number");
  }

  if (value.lt(0)) {
    throw new Error("Amount cannot be negative");
  }

  return value;
}

function assertSafeMinorUnits(value: Big): MinorUnits {
  const minorUnits = Number(value.toString());

  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) {
    throw new RangeError("Amount exceeds the safe integer range");
  }

  return minorUnits;
}

export function toMinor(
  rawAmount: RawAmount,
  currency: CurrencyCode,
): MinorUnits {
  const factor = new Big(10).pow(minorDigits(currency));
  const roundedMinorUnits = parseNonNegativeDecimal(rawAmount)
    .times(factor)
    .round(0, Big.roundHalfUp);

  return assertSafeMinorUnits(roundedMinorUnits);
}

export function normalizeAmountInput(
  rawAmount: RawAmount,
  currency: CurrencyCode,
): Money {
  const amountMinor = toMinor(rawAmount, currency);

  if (amountMinor < 1) {
    throw new Error("Amount must be at least one minor unit");
  }

  return { amountMinor, currency };
}

export function fromMinor(
  amountMinor: MinorUnits,
  currency: CurrencyCode,
): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("Minor units must be a non-negative safe integer");
  }

  const factor = new Big(10).pow(minorDigits(currency));

  return new Big(amountMinor).div(factor).toFixed(minorDigits(currency));
}
