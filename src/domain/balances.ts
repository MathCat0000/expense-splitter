import Big from "big.js";
import { convertExpenseShares, convertMoney } from "./currency";
import type {
  Expense,
  Group,
  MemberBalance,
  MemberId,
  SettlementSuggestion,
  MinorUnits,
} from "./types";

function assertKnownMember(group: Group, memberId: MemberId): void {
  if (!group.members.some((member) => member.id === memberId)) {
    throw new Error(`Unknown group member: ${memberId}`);
  }
}

function assertRateSnapshot(
  sourceCurrency: Expense["amount"]["currency"],
  targetCurrency: Group["referenceCurrency"],
  baseCurrency: Expense["exchangeRate"]["baseCurrency"],
  quoteCurrency: Expense["exchangeRate"]["quoteCurrency"],
): void {
  if (
    sourceCurrency !== targetCurrency &&
    (baseCurrency !== sourceCurrency || quoteCurrency !== targetCurrency)
  ) {
    throw new Error("Exchange rate snapshot does not match the conversion");
  }
}

function addBalance(
  balances: Map<MemberId, number>,
  memberId: MemberId,
  delta: number,
): void {
  const current = balances.get(memberId);

  if (current === undefined) {
    throw new Error(`Unknown group member: ${memberId}`);
  }

  balances.set(memberId, current + delta);
}

function applyExpense(group: Group, balances: Map<MemberId, number>, expense: Expense): void {
  assertKnownMember(group, expense.paidBy);
  for (const share of expense.shares) {
    assertKnownMember(group, share.memberId);
  }

  assertRateSnapshot(
    expense.amount.currency,
    group.referenceCurrency,
    expense.exchangeRate.baseCurrency,
    expense.exchangeRate.quoteCurrency,
  );

  const converted = convertExpenseShares(
    expense.amount,
    expense.shares,
    group.referenceCurrency,
    expense.exchangeRate.value,
  );

  addBalance(balances, expense.paidBy, converted.total.amountMinor);

  for (const share of converted.shares) {
    addBalance(balances, share.memberId, -share.owedAmountMinor);
  }
}

function applySettlement(
  group: Group,
  balances: Map<MemberId, number>,
  settlement: Group["settlements"][number],
): void {
  if (settlement.from === settlement.to) {
    throw new Error("A settlement cannot target the same member");
  }

  if (!Number.isSafeInteger(settlement.amount.amountMinor) || settlement.amount.amountMinor < 1) {
    throw new Error("Settlement amount must be a positive safe integer");
  }

  assertKnownMember(group, settlement.from);
  assertKnownMember(group, settlement.to);
  assertRateSnapshot(
    settlement.amount.currency,
    group.referenceCurrency,
    settlement.exchangeRate.baseCurrency,
    settlement.exchangeRate.quoteCurrency,
  );

  const converted = convertMoney(
    settlement.amount,
    group.referenceCurrency,
    settlement.exchangeRate.value,
  );

  addBalance(balances, settlement.from, converted.amountMinor);
  addBalance(balances, settlement.to, -converted.amountMinor);
}

export function calculateBalances(group: Group): MemberBalance[] {
  const balances = new Map<MemberId, number>(
    group.members.map((member) => [member.id, 0]),
  );

  for (const expense of group.expenses) {
    applyExpense(group, balances, expense);
  }

  for (const settlement of group.settlements) {
    applySettlement(group, balances, settlement);
  }

  const total = group.members.reduce(
    (sum, member) => sum.plus(balances.get(member.id) ?? 0),
    new Big(0),
  );

  if (!total.eq(0)) {
    throw new Error("Group balances must sum to zero");
  }

  return group.members.map((member) => ({
    memberId: member.id,
    amountMinor: balances.get(member.id) ?? 0,
  }));
}

export function suggestSettlements(
  balances: readonly MemberBalance[],
): SettlementSuggestion[] {
  const seen = new Set<MemberId>();

  for (const balance of balances) {
    if (seen.has(balance.memberId)) {
      throw new Error("Balances must contain unique members");
    }

    if (!Number.isSafeInteger(balance.amountMinor)) {
      throw new Error("Balances must contain safe integer amounts");
    }

    seen.add(balance.memberId);
  }

  const total = balances.reduce(
    (sum, balance) => sum.plus(balance.amountMinor),
    new Big(0),
  );

  if (!total.eq(0)) {
    throw new Error("Balances must sum to zero");
  }

  const creditors = balances
    .filter((balance) => balance.amountMinor > 0)
    .map((balance) => ({ memberId: balance.memberId, remaining: balance.amountMinor }));
  const debtors = balances
    .filter((balance) => balance.amountMinor < 0)
    .map((balance) => ({ memberId: balance.memberId, remaining: -balance.amountMinor }));
  const suggestions: SettlementSuggestion[] = [];

  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountMinor = Math.min(debtor.remaining, creditor.remaining);

    if (amountMinor < 1) {
      throw new Error("Settlement suggestion amount must be positive");
    }

    suggestions.push({
      from: debtor.memberId,
      to: creditor.memberId,
      amountMinor,
    });

    debtor.remaining -= amountMinor;
    creditor.remaining -= amountMinor;

    if (debtor.remaining === 0) {
      debtorIndex += 1;
    }

    if (creditor.remaining === 0) {
      creditorIndex += 1;
    }
  }

  if (debtorIndex !== debtors.length || creditorIndex !== creditors.length) {
    throw new Error("Unable to settle the provided balances");
  }

  return suggestions;
}
