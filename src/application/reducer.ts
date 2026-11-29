import type {
  AppState,
  Expense,
  Group,
  Member,
  Settlement,
  Theme,
  ActivityEventType,
  Category,
  RecurringTemplate,
} from "../domain/types";
import { calculateBalances } from "../domain/balances";
import { convertMoney } from "../domain/currency";
import Big from "big.js";
import { generateDueRecurrences } from "../domain/recurrences";

export type AppAction =
  | { type: "expense/added"; groupId: string; expense: Expense }
  | { type: "expense/updated"; groupId: string; expense: Expense }
  | { type: "expense/deleted"; groupId: string; expenseId: string }
  | { type: "settlement/added"; groupId: string; settlement: Settlement }
  | { type: "settlement/deleted"; groupId: string; settlementId: string }
  | { type: "member/added"; groupId: string; member: Member }
  | { type: "member/archived"; groupId: string; memberId: string }
  | { type: "group/created"; group: Group }
  | {
      type: "group/updated";
      groupId: string;
      patch: Pick<Group, "name" | "description" | "referenceCurrency">;
    }
  | {
      type: "group/currency-changed";
      groupId: string;
      currency: Group["referenceCurrency"];
      exchangeRate: string;
      capturedAt: string;
    }
  | { type: "group/deleted"; groupId: string }
  | { type: "preferences/theme-set"; theme: Theme }
  | { type: "recurrences/synchronized"; groupId: string; now?: string }
  | { type: "category/added"; groupId: string; category: Category }
  | { type: "recurring/template-created"; groupId: string; template: RecurringTemplate }
  | { type: "recurring/status-set"; groupId: string; templateId: string; status: RecurringTemplate["status"] };


function findGroup(state: AppState, groupId: string): Group {
  const group = state.groups.find((candidate) => candidate.id === groupId);
  if (!group) {
    throw new Error(`Unknown group: ${groupId}`);
  }
  return group;
}

function replaceGroup(
  state: AppState,
  groupId: string,
  update: (group: Group) => Group,
): AppState {
  let found = false;
  const groups = state.groups.map((group) => {
    if (group.id !== groupId) {
      return group;
    }
    found = true;
    return update(group);
  });

  if (!found) {
    throw new Error(`Unknown group: ${groupId}`);
  }

  return { ...state, groups };
}

function validateGroup(group: Group): Group {
  calculateBalances(group);
  return group;
}

function recordActivity(
  group: Group,
  type: ActivityEventType,
  entityId: string,
  actorId: string,
): Group {
  return {
    ...group,
    activity: [
      ...group.activity,
      { id: `activity:${Date.now()}:${Math.random()}`, type, entityId, actorId, occurredAt: new Date().toISOString() },
    ],
  };
}

function assertOwner(state: AppState, group: Group): void {
  if (group.ownerId !== state.localUserId) {
    throw new Error("Only the group owner can perform this operation");
  }
}

function assertUniqueId(values: string[], value: string, label: string): void {
  if (values.includes(value)) {
    throw new Error(`${label} already exists: ${value}`);
  }
}

function addExpense(group: Group, expense: Expense, actorId: string): Group {
  assertUniqueId(
    group.expenses.map((candidate) => candidate.id),
    expense.id,
    "Expense",
  );
  return recordActivity(validateGroup({ ...group, expenses: [...group.expenses, expense] }), "expense-created", expense.id, actorId);
}

function updateExpense(group: Group, expense: Expense, actorId: string): Group {
  if (!group.expenses.some((candidate) => candidate.id === expense.id)) {
    throw new Error(`Unknown expense: ${expense.id}`);
  }
  return recordActivity(validateGroup({
    ...group,
    expenses: group.expenses.map((candidate) =>
      candidate.id === expense.id ? expense : candidate,
    ),
  }), "expense-updated", expense.id, actorId);
}

function addSettlement(group: Group, settlement: Settlement, actorId: string): Group {
  assertUniqueId(
    group.settlements.map((candidate) => candidate.id),
    settlement.id,
    "Settlement",
  );
  if (settlement.from === settlement.to) {
    throw new Error("A settlement cannot have the same payer and recipient");
  }

  const balances = calculateBalances(group);
  const payerBalance = balances.find(
    (balance) => balance.memberId === settlement.from,
  );
  const recipientBalance = balances.find(
    (balance) => balance.memberId === settlement.to,
  );
  if (!payerBalance || !recipientBalance) {
    throw new Error("Settlement references an unknown member");
  }
  if (payerBalance.amountMinor >= 0) {
    throw new Error("Only a debtor can make a settlement");
  }
  if (recipientBalance.amountMinor <= 0) {
    throw new Error("Only a creditor can receive a settlement");
  }

  const amountInGroupCurrency = convertMoney(
    settlement.amount,
    group.referenceCurrency,
    settlement.exchangeRate.value,
  );
  if (amountInGroupCurrency.amountMinor > Math.abs(payerBalance.amountMinor)) {
    throw new Error("Settlement cannot exceed the payer's debt");
  }

  return recordActivity(validateGroup({
    ...group,
    settlements: [...group.settlements, settlement],
  }), "settlement-created", settlement.id, actorId);
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "expense/added":
      return replaceGroup(state, action.groupId, (group) =>
        addExpense(group, action.expense, state.localUserId),
      );

    case "expense/updated":
      return replaceGroup(state, action.groupId, (group) =>
        updateExpense(group, action.expense, state.localUserId),
      );

    case "expense/deleted":
      return replaceGroup(state, action.groupId, (group) =>
        recordActivity(validateGroup({
          ...group,
          expenses: group.expenses.filter(
            (expense) => expense.id !== action.expenseId,
          ),
        }), "expense-deleted", action.expenseId, state.localUserId),
      );

    case "settlement/added":
      return replaceGroup(state, action.groupId, (group) =>
        addSettlement(group, action.settlement, state.localUserId),
      );

    case "settlement/deleted":
      return replaceGroup(state, action.groupId, (group) =>
        recordActivity(validateGroup({
          ...group,
          settlements: group.settlements.filter(
            (settlement) => settlement.id !== action.settlementId,
          ),
        }), "settlement-deleted", action.settlementId, state.localUserId),
      );

    case "member/added":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        assertUniqueId(
          group.members.map((member) => member.id),
          action.member.id,
          "Member",
        );
        return recordActivity(validateGroup({
          ...group,
          members: [...group.members, action.member],
        }), "member-added", action.member.id, state.localUserId);
      });

    case "member/archived":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        const balance = calculateBalances(group).find(
          (candidate) => candidate.memberId === action.memberId,
        );
        if (!balance) {
          throw new Error(`Unknown member: ${action.memberId}`);
        }
        if (balance.amountMinor !== 0) {
          throw new Error("A member can only be archived after settling debt");
        }
        return recordActivity(validateGroup({
          ...group,
          members: group.members.map((member) =>
            member.id === action.memberId ? { ...member, archived: true } : member,
          ),
        }), "member-archived", action.memberId, state.localUserId);
      });

    case "group/created":
      assertOwner({ ...state, localUserId: action.group.ownerId }, action.group);
      assertUniqueId(
        state.groups.map((group) => group.id),
        action.group.id,
        "Group",
      );
      if (action.group.ownerId !== state.localUserId) {
        throw new Error("A new group must be owned by the local user");
      }
      return { ...state, groups: [...state.groups, recordActivity(validateGroup(action.group), "group-created", action.group.id, state.localUserId)] };

    case "group/updated":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        return recordActivity({ ...group, ...action.patch }, "group-updated", group.id, state.localUserId);
      });

    case "group/currency-changed":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        if (group.referenceCurrency === action.currency) {
          return group;
        }
        if ((group.currencyChangeCount ?? 0) >= 1) {
          throw new Error("The demo supports one group currency change only");
        }
        const rate = new Big(action.exchangeRate);
        if (!rate.gt(0)) {
          throw new Error("Group currency change requires a positive exchange rate");
        }
        const convertSnapshot = (snapshot: Expense["exchangeRate"]) => ({
          ...snapshot,
          quoteCurrency: action.currency,
          value: new Big(snapshot.value).times(rate).toString(),
          capturedAt: action.capturedAt,
          source: "manual-override" as const,
        });
        return recordActivity(validateGroup({
          ...group,
          referenceCurrency: action.currency,
          currencyChangeCount: 1,
          expenses: group.expenses.map((expense) => ({
            ...expense,
            exchangeRate: convertSnapshot(expense.exchangeRate),
          })),
          settlements: group.settlements.map((settlement) => ({
            ...settlement,
            exchangeRate: convertSnapshot(settlement.exchangeRate),
          })),
        }), "group-updated", group.id, state.localUserId);
      });

    case "group/deleted": {
      const group = findGroup(state, action.groupId);
      assertOwner(state, group);
      const balances = calculateBalances(group);
      if (balances.some((balance) => balance.amountMinor !== 0)) {
        throw new Error("A group can only be deleted after all balances are settled");
      }
      return {
        ...state,
        groups: state.groups.filter((candidate) => candidate.id !== group.id),
      };
    }

    case "preferences/theme-set":
      return {
        ...state,
        preferences: { ...state.preferences, theme: action.theme },
      };

    case "recurrences/synchronized":
      return replaceGroup(state, action.groupId, (group) =>
        validateGroup(
          generateDueRecurrences(
            group,
            action.now ? new Date(action.now) : new Date(),
          ),
        ),
      );

    case "category/added":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        assertUniqueId(group.categories.map((category) => category.id), action.category.id, "Category");
        return recordActivity(validateGroup({ ...group, categories: [...group.categories, action.category] }), "group-updated", action.category.id, state.localUserId);
      });

    case "recurring/template-created":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        assertUniqueId(group.recurringTemplates.map((template) => template.id), action.template.id, "Recurring template");
        const initialExpenseId = action.template.id.startsWith("recurring:") ? action.template.id.slice("recurring:".length) : undefined;
        const initialExpense = initialExpenseId ? group.expenses.find((expense) => expense.id === initialExpenseId) : undefined;
        const initialOccurrence = initialExpense ? {
          id: `occurrence:${action.template.id}:${action.template.startDate.slice(0, 10)}`,
          templateId: action.template.id,
          scheduledDate: action.template.startDate,
          expenseId: initialExpense.id,
          status: "generated" as const,
        } : undefined;
        return recordActivity(validateGroup({
          ...group,
          recurringTemplates: [...group.recurringTemplates, action.template],
          recurrenceOccurrences: initialOccurrence ? [...group.recurrenceOccurrences, initialOccurrence] : group.recurrenceOccurrences,
        }), "recurring-template-created", action.template.id, state.localUserId);
      });

    case "recurring/status-set":
      return replaceGroup(state, action.groupId, (group) => {
        assertOwner(state, group);
        if (!group.recurringTemplates.some((template) => template.id === action.templateId)) {
          throw new Error(`Unknown recurring template: ${action.templateId}`);
        }
        const eventType: ActivityEventType = action.status === "paused" ? "recurring-template-paused" : "recurring-template-updated";
        return recordActivity(validateGroup({
          ...group,
          recurringTemplates: group.recurringTemplates.map((template) => template.id === action.templateId ? { ...template, status: action.status } : template),
        }), eventType, action.templateId, state.localUserId);
      });

    default:
      return state;
  }
}
