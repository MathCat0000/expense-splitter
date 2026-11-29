import { FormEvent, useEffect, useState } from "react";
import { calculateBalances, suggestSettlements } from "./domain/balances";
import { convertMoney } from "./domain/currency";
import { fromMinor, normalizeAmountInput, toMinor } from "./domain/money";
import {
  splitByPercentage,
  splitByShares,
  splitExactly,
  splitEqually,
} from "./domain/splits";
import type {
  CurrencyCode,
  Expense,
  Group,
  Member,
  RecurringTemplate,
  Settlement,
  SplitDefinition,
} from "./domain/types";
import { resolveExchangeRate } from "./infrastructure/rates";
import {
  selectCategoryBreakdown,
  selectFilteredExpenses,
  selectTimeline,
  type ExpenseFilters,
} from "./application/selectors";
import { useExpenseApp } from "./application/store";

const CURRENCIES: CurrencyCode[] = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
  "CNY",
  "INR",
  "MXN",
];
const SPLIT_TYPES = ["equal", "exact", "percentage", "shares"] as const;
type SplitType = (typeof SPLIT_TYPES)[number];

function id(prefix: string): string {
  const suffix =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `${prefix}:${suffix}`;
}
function formatMoney(amountMinor: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    Number(fromMinor(amountMinor, currency)),
  );
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
    new Date(value),
  );
}
function dateValue(value: string): string {
  return value.slice(0, 10);
}
function memberName(group: Group, memberId: string): string {
  return (
    group.members.find((member) => member.id === memberId)?.name ??
    "Unknown member"
  );
}
function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
function categoryName(group: Group, categoryId: string): string {
  return (
    group.categories.find((category) => category.id === categoryId)?.name ??
    "Other"
  );
}

export function App() {
  const { runtime, dispatch, resetDemo } = useExpenseApp();
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = runtime.state.preferences.theme;
  }, [runtime.state.preferences.theme]);
  const toggleTheme = () =>
    dispatch({
      type: "preferences/theme-set",
      theme: runtime.state.preferences.theme === "light" ? "dark" : "light",
    });
  const enterGuest = () => {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    setEntered(true);
  };
  const leaveDashboard = () => {
    window.history.replaceState(null, "", window.location.pathname);
    setEntered(false);
  };
  if (!entered)
    return (
      <Landing
        theme={runtime.state.preferences.theme}
        onTry={enterGuest}
        onToggleTheme={toggleTheme}
      />
    );
  return (
    <Dashboard
      runtime={runtime}
      dispatch={dispatch}
      resetDemo={resetDemo}
      onLeave={leaveDashboard}
    />
  );
}

function Landing({
  theme,
  onTry,
  onToggleTheme,
}: {
  theme: "light" | "dark";
  onTry: () => void;
  onToggleTheme: () => void;
}) {
  return (
    <main className="landing-shell">
      <header className="landing-header">
        <a
          className="landing-brand"
          href="#hero"
          aria-label="Expense Splitter home"
        >
          <span className="brand-symbol" aria-hidden="true">
            ✦
          </span>
          <span>Expense Splitter</span>
        </a>
        <nav className="landing-nav" aria-label="Landing page">
          <a href="#how-it-works">How it works</a>
          <a href="#preview">The demo</a>
          <a href="#principles">Principles</a>
        </nav>
        <div className="landing-actions">
          <span className="nav-note">Frontend-only study project</span>
          <button
            className="theme-toggle"
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
          >
            <span className="theme-toggle-icon" aria-hidden="true">
              {theme === "light" ? "◐" : "○"}
            </span>
            {theme === "light" ? "Dark mode" : "Light mode"}
          </button>
          <button className="button button-primary" onClick={onTry}>
            Open demo <span aria-hidden="true">↗</span>
          </button>
        </div>
      </header>
      <section id="hero" className="hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="eyebrow-dot" /> Shared money, made legible
          </p>
          <h1>Know who owes what, without doing the math twice.</h1>
          <p className="hero-lede">
            Track group expenses, split them fairly across currencies, and turn
            balances into clear settlement suggestions.
          </p>
          <div className="hero-actions">
            <button
              className="button button-primary button-large"
              onClick={onTry}
            >
              Try as a Guest <span aria-hidden="true">↗</span>
            </button>
            <a className="text-link" href="#how-it-works">
              Explore the model <span aria-hidden="true">↓</span>
            </a>
          </div>
          <p className="microcopy">
            A pre-loaded demo opens instantly. Your changes stay in this
            browser.
          </p>
          <div className="hero-proof">
            <span className="proof-mark">✓</span>
            <span>
              <b>No account required</b>
              <small>Local-first demo with visible state</small>
            </span>
          </div>
        </div>
        <div id="preview" className="hero-preview" aria-label="Product preview">
          <div className="preview-topline">
            <span>Trip to Japan</span>
            <span className="status-pill">All balances</span>
          </div>
          <div className="preview-total">$1,248.50</div>
          <div className="preview-label">group spending in USD</div>
          <div className="preview-bars">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="preview-list">
            <div>
              <b>Alex Chen</b>
              <strong className="positive">gets back $128.40</strong>
            </div>
            <div>
              <b>Jordan Park</b>
              <strong className="negative">owes $84.20</strong>
            </div>
            <div>
              <b>Sam Rivera</b>
              <strong className="neutral">settled up</strong>
            </div>
          </div>
          <div className="preview-footer">
            <span>43 expenses</span>
            <span>5 groups</span>
            <span>3 currencies</span>
          </div>
        </div>
      </section>
      <section id="how-it-works" className="feature-row">
        <article>
          <span className="feature-number">01 / INPUT</span>
          <h2>Flexible splits</h2>
          <p>
            Equal, exact, percentage, or weighted shares. The user chooses the
            rule per expense.
          </p>
        </article>
        <article>
          <span className="feature-number">02 / COMPUTE</span>
          <h2>Stable balances</h2>
          <p>
            Rates are captured when a cost is recorded and all derived values
            stay reproducible.
          </p>
        </article>
        <article>
          <span className="feature-number">03 / OUTPUT</span>
          <h2>Simple settlement</h2>
          <p>
            Greedy pairings turn the net balance into the shortest useful path.
          </p>
        </article>
      </section>
      <section id="principles" className="landing-cta">
        <div>
          <p className="eyebrow">A clear operating model</p>
          <h2>The interface shows the transformation, not just the result.</h2>
        </div>
        <button className="button button-dark" onClick={onTry}>
          Open the workspace <span aria-hidden="true">↗</span>
        </button>
      </section>
    </main>
  );
}

interface DashboardProps {
  runtime: ReturnType<typeof useExpenseApp>["runtime"];
  dispatch: ReturnType<typeof useExpenseApp>["dispatch"];
  resetDemo: () => void;
  onLeave: () => void;
}

function Dashboard({ runtime, dispatch, resetDemo, onLeave }: DashboardProps) {
  const [selectedGroupId, setSelectedGroupId] = useState(
    runtime.state.groups[0]?.id ?? "",
  );
  const [filters, setFilters] = useState<ExpenseFilters>({});
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | undefined>();
  const [notice, setNotice] = useState(runtime.notice ?? "");
  const group =
    runtime.state.groups.find(
      (candidate) => candidate.id === selectedGroupId,
    ) ?? runtime.state.groups[0];
  useEffect(() => {
    if (
      !runtime.state.groups.some(
        (candidate) => candidate.id === selectedGroupId,
      )
    )
      setSelectedGroupId(runtime.state.groups[0]?.id ?? "");
  }, [runtime.state.groups, selectedGroupId]);
  useEffect(() => {
    if (runtime.notice) setNotice(runtime.notice);
  }, [runtime.notice]);
  function run(action: Parameters<typeof dispatch>[0], success?: string) {
    try {
      dispatch(action);
      if (success) setNotice(success);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Action could not be completed",
      );
    }
  }
  if (!group)
    return (
      <main className="empty-screen">
        <h1>No groups available</h1>
        <button className="button" onClick={resetDemo}>
          Reload demo
        </button>
      </main>
    );
  const balances = calculateBalances(group);
  const suggestions = suggestSettlements(balances);
  const filteredCount = selectFilteredExpenses(group, filters).length;
  const totalSpent = group.expenses.reduce(
    (sum, expense) =>
      sum +
      convertMoney(
        expense.amount,
        group.referenceCurrency,
        expense.exchangeRate.value,
      ).amountMinor,
    0,
  );
  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Expense Splitter</p>
          <h1>Shared money, clear decisions.</h1>
        </div>
        <div className="header-actions">
          <span className={`storage-status ${runtime.persistence}`}>
            <span />
            {runtime.persistence === "persistent"
              ? "Saved locally"
              : "Session only"}
          </span>
          <button
            className="button button-quiet"
            onClick={() =>
              run({
                type: "preferences/theme-set",
                theme:
                  runtime.state.preferences.theme === "light"
                    ? "dark"
                    : "light",
              })
            }
          >
            {runtime.state.preferences.theme === "light" ? "Dark" : "Light"}{" "}
            mode
          </button>
          <button className="button button-quiet" onClick={onLeave}>
            Landing
          </button>
        </div>
      </header>
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss notice">
            Dismiss
          </button>
        </div>
      )}
      <div className="dashboard-layout">
        <aside className="sidebar">
          <div className="sidebar-heading">
            <span>YOUR GROUPS</span>
            <GroupCreateForm
              ownerId={runtime.state.localUserId}
              onCreate={(newGroup) => {
                run(
                  { type: "group/created", group: newGroup },
                  "Group created",
                );
                setSelectedGroupId(newGroup.id);
              }}
            />
          </div>
          <div className="group-list">
            {runtime.state.groups.map((candidate) => (
              <button
                key={candidate.id}
                className={`group-nav-item ${candidate.id === group.id ? "selected" : ""}`}
                onClick={() => {
                  setSelectedGroupId(candidate.id);
                  setFilters({});
                }}
              >
                <span className="group-avatar">{initials(candidate.name)}</span>
                <span>
                  <b>{candidate.name}</b>
                  <small>{candidate.expenses.length} expenses</small>
                </span>
              </button>
            ))}
          </div>
          <div className="sidebar-footer">
            <button className="button button-quiet" onClick={resetDemo}>
              Reset demo data
            </button>
            <p>
              Guest workspace
              <br />
              No account required
            </p>
          </div>
        </aside>
        <section className="dashboard-main">
          <section className="group-hero">
            <div>
              <p className="eyebrow">Current group</p>
              <h2>{group.name}</h2>
              <p>{group.description}</p>
            </div>
            <div className="group-hero-actions">
              <span className="currency-badge">{group.referenceCurrency}</span>
              <button
                className="button button-primary"
                onClick={() => {
                  setEditingExpense(undefined);
                  setShowExpenseForm(true);
                }}
              >
                Add expense
              </button>
            </div>
          </section>
          <SummaryCards
            group={group}
            totalSpent={totalSpent}
            balances={balances}
          />
          <div className="content-grid">
            <div className="main-column">
              <section className="panel balance-panel">
                <PanelHeading
                  eyebrow="BALANCES"
                  title={
                    balances.some((balance) => balance.amountMinor !== 0)
                      ? "Who owes what"
                      : "All settled up"
                  }
                />
                <div className="balance-list">
                  {balances.map((balance) => (
                    <BalanceRow
                      key={balance.memberId}
                      group={group}
                      balance={balance}
                    />
                  ))}
                </div>
                {suggestions.length > 0 && (
                  <div className="suggestion-block">
                    <div className="subheading">Suggested settlements</div>
                    {suggestions.map((suggestion) => (
                      <div
                        className="suggestion-row"
                        key={`${suggestion.from}-${suggestion.to}`}
                      >
                        <span>
                          <b>{memberName(group, suggestion.from)}</b> pays{" "}
                          <b>{memberName(group, suggestion.to)}</b>
                        </span>
                        <strong>
                          {formatMoney(
                            suggestion.amountMinor,
                            group.referenceCurrency,
                          )}
                        </strong>
                        <SettlementQuickAction
                          group={group}
                          suggestion={suggestion}
                          onSubmit={(settlement) =>
                            run(
                              {
                                type: "settlement/added",
                                groupId: group.id,
                                settlement,
                              },
                              "Settlement recorded",
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <CategoryBreakdownPanel group={group} />
              <TimelinePanel
                group={group}
                filters={filters}
                setFilters={setFilters}
                filteredCount={filteredCount}
                onEdit={(expense) => {
                  setEditingExpense(expense);
                  setShowExpenseForm(true);
                }}
                onDelete={(expense) => {
                  if (window.confirm(`Delete ${expense.description}?`))
                    run(
                      {
                        type: "expense/deleted",
                        groupId: group.id,
                        expenseId: expense.id,
                      },
                      "Expense deleted",
                    );
                }}
              />
            </div>
            <aside className="right-column">
              <SettlementPanel
                group={group}
                onSubmit={(settlement) =>
                  run(
                    { type: "settlement/added", groupId: group.id, settlement },
                    "Settlement recorded",
                  )
                }
              />
              <MemberPanel
                group={group}
                ownerId={runtime.state.localUserId}
                onSubmit={(member) =>
                  run(
                    { type: "member/added", groupId: group.id, member },
                    "Member added",
                  )
                }
                onArchive={(memberId) =>
                  run(
                    { type: "member/archived", groupId: group.id, memberId },
                    "Member archived",
                  )
                }
              />
              <GroupSettings
                group={group}
                ownerId={runtime.state.localUserId}
                onUpdate={(patch) =>
                  run(
                    { type: "group/updated", groupId: group.id, patch },
                    "Group updated",
                  )
                }
                onCurrencyChange={(currency, rate) =>
                  run(
                    {
                      type: "group/currency-changed",
                      groupId: group.id,
                      currency,
                      exchangeRate: rate,
                      capturedAt: new Date().toISOString(),
                    },
                    "Group currency changed",
                  )
                }
                onCategoryAdd={(category) =>
                  run(
                    { type: "category/added", groupId: group.id, category },
                    "Category added",
                  )
                }
              />
              <RecurringPanel
                group={group}
                ownerId={runtime.state.localUserId}
                onStatus={(templateId, status) =>
                  run(
                    {
                      type: "recurring/status-set",
                      groupId: group.id,
                      templateId,
                      status,
                    },
                    "Recurring template updated",
                  )
                }
              />
              <ActivityPanel group={group} />
            </aside>
          </div>
        </section>
      </div>
      {showExpenseForm && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">
                  {editingExpense ? "Edit expense" : "New expense"}
                </p>
                <h2>
                  {editingExpense
                    ? editingExpense.description
                    : "Add a shared expense"}
                </h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setShowExpenseForm(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <ExpenseForm
              group={group}
              initialExpense={editingExpense}
              onCancel={() => setShowExpenseForm(false)}
              onSubmit={(expense, editing, recurringTemplate) => {
                run(
                  {
                    type: editing ? "expense/updated" : "expense/added",
                    groupId: group.id,
                    expense,
                  },
                  editing ? "Expense updated" : "Expense added",
                );
                if (recurringTemplate)
                  run(
                    {
                      type: "recurring/template-created",
                      groupId: group.id,
                      template: recurringTemplate,
                    },
                    "Recurring expense added",
                  );
                setShowExpenseForm(false);
              }}
            />
          </div>
        </div>
      )}
    </main>
  );
}

function PanelHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="panel-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h3>{title}</h3>
      </div>
    </div>
  );
}
function SummaryCards({
  group,
  totalSpent,
  balances,
}: {
  group: Group;
  totalSpent: number;
  balances: ReturnType<typeof calculateBalances>;
}) {
  const netPositive = balances
    .filter((balance) => balance.amountMinor > 0)
    .reduce((sum, balance) => sum + balance.amountMinor, 0);
  return (
    <div className="summary-grid">
      <div className="summary-card accent">
        <span>Total spent</span>
        <strong>{formatMoney(totalSpent, group.referenceCurrency)}</strong>
        <small>converted to {group.referenceCurrency}</small>
      </div>
      <div className="summary-card">
        <span>Expenses</span>
        <strong>{group.expenses.length}</strong>
        <small>across {group.categories.length} categories</small>
      </div>
      <div className="summary-card">
        <span>To be settled</span>
        <strong>{formatMoney(netPositive, group.referenceCurrency)}</strong>
        <small>
          {group.members.filter((member) => !member.archived).length} active
          members
        </small>
      </div>
    </div>
  );
}
function CategoryBreakdownPanel({ group }: { group: Group }) {
  const breakdown = selectCategoryBreakdown(group);
  const total = breakdown.reduce((sum, item) => sum + item.amountMinor, 0);
  return (
    <section className="panel breakdown-panel">
      <div className="timeline-heading">
        <PanelHeading eyebrow="SPENDING MIX" title="By category" />
        <span className="result-count">
          {formatMoney(total, group.referenceCurrency)}
        </span>
      </div>
      <div className="breakdown-list">
        {breakdown.slice(0, 6).map((item) => (
          <div className="breakdown-row" key={item.categoryId}>
            <span>{categoryName(group, item.categoryId)}</span>
            <span className="breakdown-track">
              <i style={{ width: `${item.percentage}%` }} />
            </span>
            <strong>{item.percentage}%</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
function BalanceRow({
  group,
  balance,
}: {
  group: Group;
  balance: { memberId: string; amountMinor: number };
}) {
  const member = group.members.find(
    (candidate) => candidate.id === balance.memberId,
  );
  if (!member) return null;
  return (
    <div className="balance-row">
      <span className="avatar" style={{ background: member.avatarColor }}>
        {initials(member.name)}
      </span>
      <span className="balance-person">
        <b>{member.name}</b>
        {member.archived && <small>Archived</small>}
      </span>
      <strong
        className={
          balance.amountMinor > 0
            ? "positive"
            : balance.amountMinor < 0
              ? "negative"
              : "neutral"
        }
      >
        {balance.amountMinor > 0
          ? "gets back "
          : balance.amountMinor < 0
            ? "owes "
            : "settled up "}
        {balance.amountMinor === 0
          ? ""
          : formatMoney(Math.abs(balance.amountMinor), group.referenceCurrency)}
      </strong>
    </div>
  );
}

function TimelinePanel({
  group,
  filters,
  setFilters,
  filteredCount,
  onEdit,
  onDelete,
}: {
  group: Group;
  filters: ExpenseFilters;
  setFilters: (filters: ExpenseFilters) => void;
  filteredCount: number;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}) {
  const timeline = selectTimeline(group, filters);
  return (
    <section className="panel timeline-panel">
      <div className="timeline-heading">
        <PanelHeading eyebrow="ACTIVITY" title="Expense timeline" />
        <span className="result-count">{filteredCount} expenses</span>
      </div>
      <div className="filter-bar">
        <label className="filter-field">
          Category
          <select
            aria-label="Filter by category"
            value={filters.categoryId ?? ""}
            onChange={(event) =>
              setFilters({
                ...filters,
                categoryId: event.target.value || undefined,
              })
            }
          >
            <option value="">All categories</option>
            {group.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-field">
          Member
          <select
            aria-label="Filter by member"
            value={filters.memberId ?? ""}
            onChange={(event) =>
              setFilters({
                ...filters,
                memberId: event.target.value || undefined,
              })
            }
          >
            <option value="">All members</option>
            {group.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-field">
          From
          <input
            aria-label="Filter from date"
            type="date"
            value={filters.from ?? ""}
            onChange={(event) =>
              setFilters({ ...filters, from: event.target.value || undefined })
            }
          />
        </label>
        <label className="filter-field">
          To
          <input
            aria-label="Filter to date"
            type="date"
            value={filters.to ?? ""}
            onChange={(event) =>
              setFilters({ ...filters, to: event.target.value || undefined })
            }
          />
        </label>
        <button
          type="button"
          className="button button-quiet filter-reset"
          onClick={() => setFilters({})}
        >
          Reset
        </button>
      </div>
      {timeline.length === 0 ? (
        <div className="empty-state">
          <h4>No matching activity</h4>
          <p>Reset the filters or add an expense to this group.</p>
        </div>
      ) : (
        <div className="timeline-list">
          {timeline.map((entry) =>
            entry.kind === "expense" ? (
              <div className="timeline-item" key={entry.item.id}>
                <span className="timeline-dot expense-dot" />
                <div className="timeline-content">
                  <div className="timeline-meta">
                    <span>{formatDate(entry.item.occurredAt)}</span>
                    <span className="category-tag">
                      {categoryName(group, entry.item.categoryId)}
                    </span>
                    <span className="split-tag">
                      {entry.item.split.type} split
                    </span>
                  </div>
                  <div className="timeline-title">
                    <div>
                      <h4>{entry.item.description}</h4>
                      <p>
                        {memberName(group, entry.item.paidBy)} paid ·{" "}
                        {entry.item.amount.currency}{" "}
                        {fromMinor(
                          entry.item.amount.amountMinor,
                          entry.item.amount.currency,
                        )}
                      </p>
                    </div>
                    <strong>
                      {formatMoney(
                        convertMoney(
                          entry.item.amount,
                          group.referenceCurrency,
                          entry.item.exchangeRate.value,
                        ).amountMinor,
                        group.referenceCurrency,
                      )}
                    </strong>
                  </div>
                  <div className="timeline-actions">
                    <button type="button" onClick={() => onEdit(entry.item)}>
                      Edit
                    </button>
                    <button type="button" onClick={() => onDelete(entry.item)}>
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="timeline-item settlement-item"
                key={entry.item.id}
              >
                <span className="timeline-dot settlement-dot" />
                <div className="timeline-content">
                  <div className="timeline-meta">
                    <span>{formatDate(entry.item.occurredAt)}</span>
                    <span className="settlement-tag">Settlement</span>
                  </div>
                  <div className="timeline-title">
                    <div>
                      <h4>
                        {memberName(group, entry.item.from)} paid{" "}
                        {memberName(group, entry.item.to)}
                      </h4>
                      <p>Recorded settlement</p>
                    </div>
                    <strong>
                      {formatMoney(
                        convertMoney(
                          entry.item.amount,
                          group.referenceCurrency,
                          entry.item.exchangeRate.value,
                        ).amountMinor,
                        group.referenceCurrency,
                      )}
                    </strong>
                  </div>
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </section>
  );
}

function ExpenseForm({
  group,
  initialExpense,
  onCancel,
  onSubmit,
}: {
  group: Group;
  initialExpense?: Expense;
  onCancel: () => void;
  onSubmit: (
    expense: Expense,
    editing: boolean,
    recurringTemplate?: RecurringTemplate,
  ) => void;
}) {
  const activeMembers = group.members.filter((member) => !member.archived);
  const [description, setDescription] = useState(
    initialExpense?.description ?? "",
  );
  const [amount, setAmount] = useState(
    initialExpense
      ? fromMinor(
          initialExpense.amount.amountMinor,
          initialExpense.amount.currency,
        )
      : "",
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    initialExpense?.amount.currency ?? group.referenceCurrency,
  );
  const [date, setDate] = useState(
    initialExpense
      ? dateValue(initialExpense.occurredAt)
      : new Date().toISOString().slice(0, 10),
  );
  const [categoryId, setCategoryId] = useState(
    initialExpense?.categoryId ?? group.categories[0]?.id ?? "",
  );
  const [paidBy, setPaidBy] = useState(
    initialExpense?.paidBy ?? activeMembers[0]?.id ?? "",
  );
  const [splitType, setSplitType] = useState<SplitType>(
    initialExpense?.split.type ?? "equal",
  );
  const [participantIds, setParticipantIds] = useState<string[]>(
    initialExpense?.split.type === "equal"
      ? initialExpense.split.participantIds
      : (initialExpense?.shares.map((share) => share.memberId) ??
          activeMembers.map((member) => member.id)),
  );
  const initialValues: Record<string, string> = {};
  if (initialExpense?.split.type === "exact")
    initialExpense.split.entries.forEach((entry) => {
      initialValues[entry.memberId] = fromMinor(
        entry.amountMinor,
        initialExpense.amount.currency,
      );
    });
  if (initialExpense?.split.type === "percentage")
    initialExpense.split.entries.forEach((entry) => {
      initialValues[entry.memberId] = entry.percentage;
    });
  if (initialExpense?.split.type === "shares")
    initialExpense.split.entries.forEach((entry) => {
      initialValues[entry.memberId] = String(entry.shares);
    });
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [error, setError] = useState("");
  const [manualRate, setManualRate] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState<"weekly" | "biweekly" | "monthly">(
    "monthly",
  );
  const allSelected = participantIds.length === activeMembers.length;
  function toggleParticipant(memberId: string) {
    setParticipantIds((current) =>
      current.includes(memberId)
        ? current.filter((idValue) => idValue !== memberId)
        : [...current, memberId],
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      if (!description.trim()) throw new Error("Description is required");
      if (!paidBy) throw new Error("Select who paid");
      const money = normalizeAmountInput(amount, currency);
      const selected = activeMembers.filter((member) =>
        participantIds.includes(member.id),
      );
      if (selected.length === 0)
        throw new Error("Select at least one participant");
      let split: SplitDefinition;
      let shares;
      if (splitType === "equal") {
        split = {
          type: "equal",
          participantIds: selected.map((member) => member.id),
        };
        shares = splitEqually(money.amountMinor, split.participantIds);
      } else if (splitType === "exact") {
        const entries = selected.map((member) => ({
          memberId: member.id,
          amountMinor: toMinor(values[member.id] ?? "0", currency),
        }));
        split = { type: "exact", entries };
        shares = splitExactly(money.amountMinor, entries);
      } else if (splitType === "percentage") {
        const entries = selected.map((member) => ({
          memberId: member.id,
          percentage: values[member.id] ?? "0",
        }));
        split = { type: "percentage", entries };
        shares = splitByPercentage(money.amountMinor, entries);
      } else {
        const entries = selected.map((member) => ({
          memberId: member.id,
          shares: Number(values[member.id] ?? "0"),
        }));
        split = { type: "shares", entries };
        shares = splitByShares(money.amountMinor, entries);
      }
      const rate = await resolveExchangeRate(
        currency,
        group.referenceCurrency,
        date,
      );
      const snapshot = manualRate.trim()
        ? {
            ...rate.snapshot,
            value: manualRate.trim(),
            source: "manual-override" as const,
          }
        : rate.snapshot;
      const occurredAt = new Date(`${date}T12:00:00.000Z`).toISOString();
      const expense: Expense = {
        id: initialExpense?.id ?? id("expense"),
        description: description.trim(),
        amount: money,
        occurredAt,
        createdAt: initialExpense?.createdAt ?? new Date().toISOString(),
        updatedAt: initialExpense ? new Date().toISOString() : undefined,
        paidBy,
        shares,
        split,
        categoryId,
        exchangeRate: snapshot,
        notes: initialExpense?.notes,
      };
      const recurringTemplate =
        recurring && !initialExpense
          ? ({
              id: `recurring:${expense.id}`,
              prototype: {
                description: expense.description,
                amount: expense.amount,
                paidBy: expense.paidBy,
                split: expense.split,
                exchangeRate: expense.exchangeRate,
                categoryId: expense.categoryId,
                notes: expense.notes,
              },
              rule:
                frequency === "monthly"
                  ? {
                      frequency: "monthly" as const,
                      dayOfMonth: new Date(occurredAt).getUTCDate(),
                      invalidDayPolicy: "last-day" as const,
                    }
                  : { frequency, weekday: new Date(occurredAt).getUTCDay() },
              startDate: occurredAt,
              status: "active" as const,
            } satisfies RecurringTemplate)
          : undefined;
      onSubmit(expense, Boolean(initialExpense), recurringTemplate);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Expense could not be saved",
      );
    }
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <label>
        Description
        <input
          autoFocus
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Dinner, rent, tickets..."
        />
      </label>
      <div className="form-row">
        <label>
          Amount
          <input
            required
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
          />
        </label>
        <label>
          Currency
          <select
            value={currency}
            onChange={(event) =>
              setCurrency(event.target.value as CurrencyCode)
            }
          >
            {CURRENCIES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          Paid by
          <select
            value={paidBy}
            onChange={(event) => setPaidBy(event.target.value)}
          >
            {activeMembers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {group.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Manual exchange rate (optional)
        <input
          inputMode="decimal"
          value={manualRate}
          onChange={(event) => setManualRate(event.target.value)}
          placeholder="Use API/reference rate"
        />
      </label>
      <fieldset>
        <legend>Split method</legend>
        <div className="segmented">
          {SPLIT_TYPES.map((type) => (
            <button
              type="button"
              key={type}
              className={splitType === type ? "active" : ""}
              onClick={() => setSplitType(type)}
            >
              {type}
            </button>
          ))}
        </div>
        <div className="participant-grid">
          <label className="check-row">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() =>
                setParticipantIds(
                  allSelected ? [] : activeMembers.map((member) => member.id),
                )
              }
            />
            All active members
          </label>
          {activeMembers.map((member) => (
            <label className="check-row" key={member.id}>
              <input
                type="checkbox"
                checked={participantIds.includes(member.id)}
                onChange={() => toggleParticipant(member.id)}
              />
              {member.name}
            </label>
          ))}
        </div>
        {splitType !== "equal" && (
          <div className="split-inputs">
            {activeMembers
              .filter((member) => participantIds.includes(member.id))
              .map((member) => (
                <label key={member.id}>
                  {member.name}
                  <input
                    inputMode="decimal"
                    value={
                      values[member.id] ??
                      (splitType === "percentage"
                        ? "0"
                        : splitType === "shares"
                          ? "1"
                          : "0.00")
                    }
                    onChange={(event) =>
                      setValues({ ...values, [member.id]: event.target.value })
                    }
                  />
                  {splitType === "percentage" && <small>%</small>}
                </label>
              ))}
          </div>
        )}
      </fieldset>
      {!initialExpense && (
        <div className="recurring-controls">
          <label className="check-row">
            <input
              type="checkbox"
              checked={recurring}
              onChange={(event) => setRecurring(event.target.checked)}
            />
            Make recurring
          </label>
          {recurring && (
            <label>
              Frequency
              <select
                value={frequency}
                onChange={(event) =>
                  setFrequency(event.target.value as typeof frequency)
                }
              >
                <option value="weekly">Weekly</option>
                <option value="biweekly">Biweekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
          )}
        </div>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="button button-quiet"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button className="button button-primary">
          {initialExpense ? "Save changes" : "Add expense"}
        </button>
      </div>
    </form>
  );
}

function SettlementPanel({
  group,
  onSubmit,
}: {
  group: Group;
  onSubmit: (settlement: Settlement) => void;
}) {
  const balances = calculateBalances(group);
  const activeMembers = group.members.filter((member) => !member.archived);
  const debtors = balances.filter(
    (balance) =>
      balance.amountMinor < 0 &&
      activeMembers.some((member) => member.id === balance.memberId),
  );
  const creditors = balances.filter(
    (balance) =>
      balance.amountMinor > 0 &&
      activeMembers.some((member) => member.id === balance.memberId),
  );
  const [from, setFrom] = useState(debtors[0]?.memberId ?? "");
  const [to, setTo] = useState(
    creditors.find((balance) => balance.memberId !== from)?.memberId ?? "",
  );
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    setFrom(debtors[0]?.memberId ?? "");
    setTo(
      creditors.find(
        (balance) => balance.memberId !== (debtors[0]?.memberId ?? ""),
      )?.memberId ?? "",
    );
    setAmount("");
    setError("");
  }, [group.id, group.expenses.length, group.settlements.length]);
  const availableRecipients = creditors.filter(
    (balance) => balance.memberId !== from,
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      if (!from || !to) throw new Error("Select a debtor and a creditor");
      if (from === to)
        throw new Error("A settlement needs two different members");
      const money = normalizeAmountInput(amount, group.referenceCurrency);
      const rate = await resolveExchangeRate(
        group.referenceCurrency,
        group.referenceCurrency,
      );
      onSubmit({
        id: id("settlement"),
        from,
        to,
        amount: money,
        occurredAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        exchangeRate: rate.snapshot,
      });
      setAmount("");
      setError("");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Settlement could not be saved",
      );
    }
  }
  if (debtors.length === 0 || creditors.length === 0)
    return (
      <section className="panel compact-panel settlement-panel">
        <PanelHeading eyebrow="SETTLE UP" title="Record a payment" />
        <p className="empty-copy">
          There are no open debtor/creditor pairs in this group.
        </p>
      </section>
    );
  return (
    <section className="panel compact-panel settlement-panel">
      <PanelHeading eyebrow="SETTLE UP" title="Record a payment" />
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <form className="form-stack" onSubmit={submit}>
        <label>
          From
          <select
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              if (event.target.value === to)
                setTo(
                  creditors.find(
                    (balance) => balance.memberId !== event.target.value,
                  )?.memberId ?? "",
                );
            }}
          >
            {debtors.map((balance) => (
              <option key={balance.memberId} value={balance.memberId}>
                {memberName(group, balance.memberId)}
              </option>
            ))}
          </select>
        </label>
        <label>
          To
          <select value={to} onChange={(event) => setTo(event.target.value)}>
            {availableRecipients.map((balance) => (
              <option key={balance.memberId} value={balance.memberId}>
                {memberName(group, balance.memberId)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Amount
          <input
            required
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
          />
        </label>
        <button type="submit" className="button button-primary">
          Record settlement
        </button>
      </form>
    </section>
  );
}
function SettlementQuickAction({
  group,
  suggestion,
  onSubmit,
}: {
  group: Group;
  suggestion: { from: string; to: string; amountMinor: number };
  onSubmit: (settlement: Settlement) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        className="text-button"
        onClick={() => setOpen(true)}
      >
        Use suggestion
      </button>
    );
  return (
    <button
      type="button"
      className="button button-small"
      onClick={() =>
        onSubmit({
          id: id("settlement"),
          from: suggestion.from,
          to: suggestion.to,
          amount: {
            amountMinor: suggestion.amountMinor,
            currency: group.referenceCurrency,
          },
          occurredAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          exchangeRate: {
            baseCurrency: group.referenceCurrency,
            quoteCurrency: group.referenceCurrency,
            value: "1",
            capturedAt: new Date().toISOString(),
            source: "manual-override",
          },
        })
      }
    >
      Confirm payment
    </button>
  );
}

function MemberPanel({
  group,
  ownerId,
  onSubmit,
  onArchive,
}: {
  group: Group;
  ownerId: string;
  onSubmit: (member: Member) => void;
  onArchive: (memberId: string) => void;
}) {
  const [name, setName] = useState("");
  return (
    <section className="panel compact-panel">
      <PanelHeading
        eyebrow="MEMBERS"
        title={`${group.members.length} people`}
      />
      <div className="member-stack">
        {group.members.map((member) => (
          <div className="member-line" key={member.id}>
            <span className="avatar" style={{ background: member.avatarColor }}>
              {initials(member.name)}
            </span>
            <span>
              <b>{member.name}</b>
              {member.archived && <small>Archived</small>}
            </span>
            {ownerId === group.ownerId && !member.archived && (
              <button
                className="text-button"
                onClick={() => onArchive(member.id)}
              >
                Archive
              </button>
            )}
          </div>
        ))}
      </div>
      {ownerId === group.ownerId && (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            onSubmit({
              id: id("member"),
              name: name.trim(),
              avatarColor: "#7c6cf2",
              archived: false,
            });
            setName("");
          }}
        >
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Add a member"
          />
          <button className="button button-small">Add</button>
        </form>
      )}
    </section>
  );
}
function ActivityPanel({ group }: { group: Group }) {
  const events = [...group.activity].reverse().slice(0, 8);
  return (
    <section className="panel compact-panel">
      <PanelHeading eyebrow="AUDIT TRAIL" title="Recent changes" />
      {events.length === 0 ? (
        <p className="empty-copy">
          Mutations made in this demo will appear here.
        </p>
      ) : (
        <div className="activity-list">
          {events.map((event) => (
            <div className="activity-line" key={event.id}>
              <span className="activity-marker" />
              <span>
                <b>{event.type.replaceAll("-", " ")}</b>
                <small>{formatDate(event.occurredAt)}</small>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
function GroupCreateForm({
  ownerId,
  onCreate,
}: {
  ownerId: string;
  onCreate: (group: Group) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open)
    return (
      <button
        className="icon-button"
        onClick={() => setOpen(true)}
        aria-label="Create group"
      >
        +
      </button>
    );
  return (
    <form
      className="group-create-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        const now = new Date().toISOString();
        onCreate({
          id: id("group"),
          name: name.trim(),
          description: "A new shared expense group.",
          referenceCurrency: "EUR",
          currencyChangeCount: 0,
          createdAt: now,
          ownerId,
          members: [
            {
              id: id("member"),
              name: "You",
              avatarColor: "#7c6cf2",
              archived: false,
              localUserId: ownerId,
            },
          ],
          categories: [
            { id: "category:other", name: "Other", kind: "predefined" },
          ],
          expenses: [],
          settlements: [],
          recurringTemplates: [],
          recurrenceOccurrences: [],
          activity: [],
        });
        setName("");
        setOpen(false);
      }}
    >
      <input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Group name"
      />
      <button className="button button-small">Create</button>
    </form>
  );
}
function GroupSettings({
  group,
  ownerId,
  onUpdate,
  onCurrencyChange,
  onCategoryAdd,
}: {
  group: Group;
  ownerId: string;
  onUpdate: (
    patch: Pick<Group, "name" | "description" | "referenceCurrency">,
  ) => void;
  onCurrencyChange: (currency: CurrencyCode, rate: string) => void;
  onCategoryAdd: (category: {
    id: string;
    name: string;
    kind: "custom";
  }) => void;
}) {
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description);
  const [currency, setCurrency] = useState<CurrencyCode>(
    group.referenceCurrency,
  );
  const [rate, setRate] = useState("1");
  const [category, setCategory] = useState("");
  useEffect(() => {
    setName(group.name);
    setDescription(group.description);
    setCurrency(group.referenceCurrency);
  }, [group]);
  return (
    <section className="panel compact-panel">
      <PanelHeading eyebrow="GROUP SETTINGS" title="Configuration" />
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          onUpdate({
            name: name.trim(),
            description,
            referenceCurrency: group.referenceCurrency,
          });
        }}
      >
        <label>
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Description
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
          />
        </label>
        <button className="button button-small">Save details</button>
      </form>
      {ownerId === group.ownerId && (
        <div className="currency-change">
          <label>
            Reference currency
            <select
              disabled={(group.currencyChangeCount ?? 0) >= 1}
              value={currency}
              onChange={(event) =>
                setCurrency(event.target.value as CurrencyCode)
              }
            >
              {CURRENCIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          {currency !== group.referenceCurrency && (
            <>
              <label>
                Historical rate ({group.referenceCurrency} → {currency})
                <input
                  value={rate}
                  onChange={(event) => setRate(event.target.value)}
                  inputMode="decimal"
                />
              </label>
              <button
                type="button"
                className="button button-quiet"
                onClick={() => onCurrencyChange(currency, rate)}
                disabled={(group.currencyChangeCount ?? 0) >= 1}
              >
                Apply one-time change
              </button>
            </>
          )}
          {(group.currencyChangeCount ?? 0) >= 1 && (
            <small>One currency change already used in this demo.</small>
          )}
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!category.trim()) return;
              onCategoryAdd({
                id: `category:${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
                name: category.trim(),
                kind: "custom",
              });
              setCategory("");
            }}
          >
            <input
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="Custom category"
            />
            <button className="button button-small">Add</button>
          </form>
        </div>
      )}
    </section>
  );
}
function RecurringPanel({
  group,
  ownerId,
  onStatus,
}: {
  group: Group;
  ownerId: string;
  onStatus: (templateId: string, status: RecurringTemplate["status"]) => void;
}) {
  return (
    <section className="panel compact-panel recurring-panel">
      <PanelHeading
        eyebrow="RECURRING"
        title={`${group.recurringTemplates.length} templates`}
      />
      {group.recurringTemplates.length === 0 ? (
        <p className="empty-copy">Mark an expense recurring when adding it.</p>
      ) : (
        <div className="recurring-list">
          {group.recurringTemplates.slice(0, 5).map((template) => (
            <div className="recurring-item" key={template.id}>
              <div className="recurring-copy">
                <b>{template.prototype.description}</b>
                <small>
                  <span className="recurring-status">{template.status}</span>
                  {template.rule.frequency} ·{" "}
                  {formatMoney(
                    template.prototype.amount.amountMinor,
                    template.prototype.amount.currency,
                  )}
                </small>
              </div>
              {ownerId === group.ownerId && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    onStatus(
                      template.id,
                      template.status === "paused" ? "active" : "paused",
                    )
                  }
                >
                  {template.status === "paused" ? "Resume" : "Pause"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
