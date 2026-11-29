/**
 * Domain contract for Expense Splitter.
 *
 * These types describe the canonical in-memory state. They are not runtime
 * validation: JSON loaded from localStorage or the seed must be validated
 * before it is treated as this domain state.
 */

// IDs are opaque strings. Their uniqueness and cross-entity references are
// runtime invariants, not properties TypeScript can prove by itself here.
export type LocalUserId = string;
export type GroupId = string;
export type MemberId = string;
export type CategoryId = string;
export type ExpenseId = string;
export type SettlementId = string;
export type RecurringTemplateId = string;
export type RecurrenceOccurrenceId = string;
export type ActivityEventId = string;

export type IsoTimestamp = string;
export type DecimalString = string;

export type CurrencyCode =
  | "USD"
  | "EUR"
  | "GBP"
  | "JPY"
  | "CAD"
  | "AUD"
  | "CHF"
  | "CNY"
  | "INR"
  | "MXN";

export type MinorUnits = number;

export interface Money {
  amountMinor: MinorUnits;
  currency: CurrencyCode;
}

export type ExchangeRateSource =
  | "frankfurter"
  | "cache"
  | "reference-file"
  | "manual-override"
  | "seed";

export interface ExchangeRateSnapshot {
  baseCurrency: CurrencyCode;
  quoteCurrency: CurrencyCode;
  value: DecimalString;
  capturedAt: IsoTimestamp;
  source: ExchangeRateSource;
}

export interface LocalUser {
  id: LocalUserId;
}

export interface Member {
  id: MemberId;
  name: string;
  email?: string;
  avatarColor: string;
  archived: boolean;
  localUserId?: LocalUserId;
}

export type CategoryKind = "predefined" | "custom";

export interface Category {
  id: CategoryId;
  name: string;
  kind: CategoryKind;
  icon?: string;
  color?: string;
}

export interface EqualSplitDefinition {
  type: "equal";
  participantIds: MemberId[];
}

export interface ExactSplitEntry {
  memberId: MemberId;
  amountMinor: MinorUnits;
}

export interface ExactSplitDefinition {
  type: "exact";
  entries: ExactSplitEntry[];
}

export interface PercentageSplitEntry {
  memberId: MemberId;
  percentage: DecimalString;
}

export interface PercentageSplitDefinition {
  type: "percentage";
  entries: PercentageSplitEntry[];
}

export interface SharesSplitEntry {
  memberId: MemberId;
  shares: number;
}

export interface SharesSplitDefinition {
  type: "shares";
  entries: SharesSplitEntry[];
}

export type SplitDefinition =
  | EqualSplitDefinition
  | ExactSplitDefinition
  | PercentageSplitDefinition
  | SharesSplitDefinition;

export interface ExpenseShare {
  memberId: MemberId;
  owedAmountMinor: MinorUnits;
}

export interface MemberBalance {
  memberId: MemberId;
  amountMinor: MinorUnits;
}

export interface SettlementSuggestion {
  from: MemberId;
  to: MemberId;
  amountMinor: MinorUnits;
}

export interface Expense {
  id: ExpenseId;
  description: string;
  amount: Money;
  occurredAt: IsoTimestamp;
  createdAt: IsoTimestamp;
  updatedAt?: IsoTimestamp;
  paidBy: MemberId;
  shares: ExpenseShare[];
  split: SplitDefinition;
  categoryId: CategoryId;
  exchangeRate: ExchangeRateSnapshot;
  notes?: string;
  recurrenceOccurrenceId?: RecurrenceOccurrenceId;
}

export interface Settlement {
  id: SettlementId;
  from: MemberId;
  to: MemberId;
  amount: Money;
  occurredAt: IsoTimestamp;
  createdAt: IsoTimestamp;
  exchangeRate: ExchangeRateSnapshot;
}

export interface RecurringExpensePrototype {
  description: string;
  amount: Money;
  paidBy: MemberId;
  split: SplitDefinition;
  exchangeRate: ExchangeRateSnapshot;
  categoryId: CategoryId;
  notes?: string;
}

export interface WeeklyRecurrenceRule {
  frequency: "weekly";
  weekday: number;
}

export interface BiweeklyRecurrenceRule {
  frequency: "biweekly";
  weekday: number;
}

export interface MonthlyRecurrenceRule {
  frequency: "monthly";
  dayOfMonth: number;
  invalidDayPolicy: "last-day";
}

export type RecurrenceRule =
  | WeeklyRecurrenceRule
  | BiweeklyRecurrenceRule
  | MonthlyRecurrenceRule;

export type RecurringTemplateStatus = "active" | "paused" | "ended";

export interface RecurringTemplate {
  id: RecurringTemplateId;
  prototype: RecurringExpensePrototype;
  rule: RecurrenceRule;
  startDate: IsoTimestamp;
  endDate?: IsoTimestamp;
  status: RecurringTemplateStatus;
}

export type RecurrenceOccurrenceStatus = "generated" | "cancelled";

export interface RecurrenceOccurrence {
  id: RecurrenceOccurrenceId;
  templateId: RecurringTemplateId;
  scheduledDate: IsoTimestamp;
  expenseId: ExpenseId;
  status: RecurrenceOccurrenceStatus;
}

export type ActivityEventType =
  | "group-created"
  | "group-updated"
  | "member-added"
  | "member-archived"
  | "expense-created"
  | "expense-updated"
  | "expense-deleted"
  | "settlement-created"
  | "settlement-updated"
  | "settlement-deleted"
  | "recurring-template-created"
  | "recurring-template-updated"
  | "recurring-template-paused";

export interface ActivityEvent {
  id: ActivityEventId;
  type: ActivityEventType;
  occurredAt: IsoTimestamp;
  actorId?: LocalUserId;
  entityId: string;
}

export interface Group {
  id: GroupId;
  name: string;
  description: string;
  referenceCurrency: CurrencyCode;
  currencyChangeCount?: number;
  createdAt: IsoTimestamp;
  ownerId: LocalUserId;
  members: Member[];
  categories: Category[];
  expenses: Expense[];
  settlements: Settlement[];
  recurringTemplates: RecurringTemplate[];
  recurrenceOccurrences: RecurrenceOccurrence[];
  activity: ActivityEvent[];
}

export type Theme = "light" | "dark";

export interface UserPreferences {
  theme: Theme;
}

export interface AppState {
  localUserId: LocalUserId;
  groups: Group[];
  preferences: UserPreferences;
}

export interface StorageEnvelope {
  schemaVersion: number;
  savedAt: IsoTimestamp;
  state: AppState;
}
