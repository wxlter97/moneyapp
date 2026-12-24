/**
 * Lo anotado sin conexión (ver `store/outbox.ts`) sumado a lo último que mandó el
 * servidor: saldos, presupuesto, totales y listas lo cuentan desde que se anota. Las
 * mismas reglas que el backend (`balance_deltas`, `budget_vs_actual`, `savings_flow`).
 * Sin nada pendiente, cada función devuelve lo que recibió, sin copiar.
 */
import type { TransactionListParams } from '@/api/resources';
import type {
  BudgetReport,
  Category,
  DashboardSummary,
  ExchangeRate,
  Money,
  NetWorthBreakdown,
  Paginated,
  Transaction,
  TransactionTotals,
  Wallet,
  WalletPeriodSummary,
} from '@/api/types';
import { toNumber } from '@/lib/money';
import type { OutboxItem } from '@/store/outbox';

export interface Unsent {
  transactions: Transaction[];
  wallets: Map<string, Wallet>;
  categories: Map<string, Category>;
  baseCurrency: string;
  rates: Map<string, number>;
}

const plus = (value: Money | null | undefined, delta: number): Money =>
  (toNumber(value) + delta).toFixed(2);

function savingsFlow(
  input: OutboxItem['input'],
  type: Transaction['type'],
  wallets: Map<string, Wallet>,
  category: Category | undefined,
): Transaction['savings_flow'] {
  if (type === 'expense') return category?.is_savings ? 'in' : null;
  if (type !== 'transfer') return null;
  const leaves = wallets.get(input.wallet)?.purpose === 'savings';
  const enters = wallets.get(input.to_wallet ?? '')?.purpose === 'savings';
  if (leaves) return enters ? null : 'out';
  return enters || category?.is_savings ? 'in' : null;
}

/** Arma los movimientos como los devolvería el servidor. Lo que ya rechazó no cuenta. */
export function buildUnsent(
  items: OutboxItem[],
  wallets: Wallet[],
  categories: Category[],
  rates: ExchangeRate[],
  baseCurrency: string,
): Unsent {
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const transactions = items.flatMap((item): Transaction[] => {
    const { input } = item;
    const wallet = walletMap.get(input.wallet);
    if (item.error || !wallet) return [];
    const category = categoryMap.get(input.category ?? '');
    const type = input.type ?? category?.type ?? 'expense';
    return [
      {
        id: item.id,
        unsent: true,
        type,
        wallet: input.wallet,
        to_wallet: input.to_wallet ?? null,
        category: input.category ?? null,
        amount: input.amount,
        currency: wallet.currency,
        description: input.description ?? '',
        date: input.date,
        has_receipt: false,
        counts_toward_budget:
          type === 'transfer' && !input.category ? false : (input.counts_toward_budget ?? true),
        is_autopay: input.is_autopay ?? false,
        merchant: input.merchant ?? null,
        source: 'manual',
        is_recurring: false,
        is_refundable: input.is_refundable ?? false,
        is_refunded: false,
        refund_of: null,
        refund_transaction_id: null,
        savings_flow: savingsFlow(input, type, walletMap, category),
        split_group: null,
        paid_by: null,
        paid_by_name: null,
        shares: [],
        tags: [],
        loyalty_earnings: [],
        created_by: item.userId,
        created_at: input.date,
        updated_at: input.date,
      },
    ];
  });
  return {
    transactions,
    wallets: walletMap,
    categories: categoryMap,
    baseCurrency,
    rates: new Map(rates.map((r) => [r.currency, toNumber(r.rate_to_base)])),
  };
}

/** En la moneda del presupuesto; `null` si no hay tasa: el servidor tampoco lo cuenta. */
function toBase(amount: number, currency: string, unsent: Unsent): number | null {
  if (currency === unsent.baseCurrency) return amount;
  const rate = unsent.rates.get(currency);
  return rate ? amount * rate : null;
}

function effectOn(txn: Transaction, walletId: string): number {
  const amount = toNumber(txn.amount);
  let effect = 0;
  if (txn.wallet === walletId) effect += txn.type === 'income' ? amount : -amount;
  if (txn.type === 'transfer' && txn.to_wallet === walletId) effect += amount;
  return effect;
}

const ownDelta = (unsent: Unsent, walletId: string) =>
  unsent.transactions.reduce((total, t) => total + effectOn(t, walletId), 0);

/** Lo propio más lo de las carteras que agrupa. */
function treeDelta(unsent: Unsent, walletId: string): number {
  let total = ownDelta(unsent, walletId);
  for (const w of unsent.wallets.values()) {
    if (w.parent === walletId) total += treeDelta(unsent, w.id);
  }
  return total;
}

export function walletWithUnsent(wallet: Wallet, unsent: Unsent | null): Wallet {
  if (!unsent) return wallet;
  const own = ownDelta(unsent, wallet.id);
  const tree = treeDelta(unsent, wallet.id);
  if (own === 0 && tree === 0) return wallet;
  const balance = toNumber(wallet.current_balance) + own;
  const goal = toNumber(wallet.goal_amount);
  return {
    ...wallet,
    current_balance: balance.toFixed(2),
    aggregated_balance: plus(wallet.aggregated_balance, tree),
    available_credit: wallet.available_credit == null ? null : plus(wallet.available_credit, own),
    progress_pct:
      wallet.progress_pct == null || !goal
        ? wallet.progress_pct
        : wallet.purpose === 'debt'
          ? 1 - Math.abs(balance) / goal
          : balance / goal,
  };
}

export function netWorthWithUnsent(data: NetWorthBreakdown, unsent: Unsent | null): NetWorthBreakdown {
  if (!unsent) return data;
  let net = 0;
  const byPurpose = { ...data.by_purpose };
  for (const w of unsent.wallets.values()) {
    const delta = toBase(ownDelta(unsent, w.id), w.currency, unsent);
    if (!delta) continue;
    if (w.counts_toward_net_worth) net += delta;
    byPurpose[w.purpose] = plus(byPurpose[w.purpose], delta);
  }
  return { ...data, net: plus(data.net, net), by_purpose: byPurpose };
}

export function summaryWithUnsent(
  data: DashboardSummary,
  unsent: Unsent | null,
): DashboardSummary {
  if (!unsent) return data;
  const month = { ...data.month };
  const prefix = `${month.year}-${String(month.month).padStart(2, '0')}`;
  let top = data.top_expense_categories;
  for (const t of unsent.transactions) {
    const amount = toBase(toNumber(t.amount), t.currency, unsent);
    if (amount == null || !t.date.startsWith(prefix)) continue;
    if (t.type === 'income') {
      month.income = plus(month.income, amount);
      month.net = plus(month.net, amount);
    } else if (t.savings_flow) {
      month.savings = plus(month.savings, t.savings_flow === 'in' ? amount : -amount);
    } else {
      if (t.type === 'transfer' && !t.category) continue;
      month.expenses = plus(month.expenses, amount);
      month.net = plus(month.net, -amount);
      if (!t.category) continue;
      const known = top.some((r) => r.category === t.category);
      if (known) {
        top = top.map((r) => (r.category === t.category ? { ...r, spent: plus(r.spent, amount) } : r));
      } else if (top.length < 5) {
        // Con la lista llena no se sabe cuánto llevaba esta categoría.
        const name = unsent.categories.get(t.category)?.name ?? null;
        top = [...top, { category: t.category, category_name: name, spent: amount.toFixed(2) }];
      }
    }
  }
  top = [...top].sort((a, b) => toNumber(b.spent) - toNumber(a.spent));
  const net_worth = netWorthWithUnsent(
    { net: data.net_worth, base_currency: data.base_currency } as NetWorthBreakdown,
    unsent,
  ).net;
  return { ...data, month, net_worth, top_expense_categories: top };
}

export function budgetWithUnsent(data: BudgetReport, unsent: Unsent | null): BudgetReport {
  if (!unsent) return data;
  const result: BudgetReport = {
    ...data,
    rows: [...data.rows],
    groups: data.groups.map((g) => ({ ...g, rows: [...g.rows] })),
    totals: { ...data.totals },
    savings: { ...data.savings },
  };
  let changed = false;
  for (const t of unsent.transactions) {
    if (t.type === 'income' || !t.category) continue;
    if (t.date < data.period_start || t.date > data.period_end) continue;
    const category = unsent.categories.get(t.category);
    const converted = toBase(toNumber(t.amount), t.currency, unsent);
    if (!t.counts_toward_budget) {
      if (converted != null && !t.savings_flow) {
        changed = true;
        result.off_budget = plus(result.off_budget, converted);
      }
      continue;
    }
    if (converted == null || !category) continue;
    const amount = category.is_savings && t.savings_flow === 'out' ? -converted : converted;
    changed = true;

    const spend = <T extends { spent: Money; remaining: Money }>(row: T): T => ({
      ...row,
      spent: plus(row.spent, amount),
      remaining: plus(row.remaining, -amount),
    });
    const isRow = (r: { category: string }) => r.category === t.category;
    const newRow = {
      category: t.category,
      category_name: category.name,
      budgeted: '0.00',
      spent: '0.00',
      remaining: '0.00',
      provision: '0.00',
      is_savings: category.is_savings,
    };
    const addTo = (rows: BudgetReport['rows']) =>
      rows.some(isRow) ? rows.map((r) => (isRow(r) ? spend(r) : r)) : [...rows, spend(newRow)];

    result.rows = addTo(result.rows);
    if (category.is_savings) result.savings = spend(result.savings);
    else result.totals = spend(result.totals);

    const groupId = category.parent ?? category.id;
    const isGroup = (g: BudgetReport['groups'][number]) =>
      g.group === groupId && g.is_savings === category.is_savings;
    if (!result.groups.some(isGroup)) {
      result.groups.push({
        group: groupId,
        group_name: unsent.categories.get(groupId)?.name ?? 'Sin grupo',
        is_savings: category.is_savings,
        budgeted: '0.00',
        provision: '0.00',
        spent: '0.00',
        remaining: '0.00',
        rows: [],
      });
    }
    result.groups = result.groups.map((g) => (isGroup(g) ? { ...spend(g), rows: addTo(g.rows) } : g));
  }
  return changed ? result : data;
}

/** Los que cumplen el filtro. Con uno que no se sabe evaluar acá (búsqueda, etiquetas…),
 * ninguno: es una consulta puntual, no un saldo. */
function matching(unsent: Unsent, params: TransactionListParams): Transaction[] {
  const { date_after, date_before, wallet, category, ...rest } = params;
  if (Object.values(rest).some((v) => v !== undefined)) return [];
  return unsent.transactions.filter(
    (t) =>
      (!date_after || t.date >= date_after) &&
      (!date_before || t.date <= date_before) &&
      (!wallet || t.wallet === wallet || t.to_wallet === wallet) &&
      (!category || t.category === category),
  );
}

/** `list` viene de lo más nuevo a lo más viejo; lo pendiente va primero en su día. */
export function listWithUnsent(
  list: Transaction[],
  unsent: Unsent | null,
  params: TransactionListParams,
): Transaction[] {
  if (!unsent) return list;
  return pagesWithUnsent([{ count: 0, next: null, previous: null, results: list }], unsent, params)[0]!
    .results;
}

export function pagesWithUnsent(
  pages: Paginated<Transaction>[],
  unsent: Unsent | null,
  params: TransactionListParams,
): Paginated<Transaction>[] {
  if (!unsent || pages.length === 0) return pages;
  // Ya llegó, pero todavía no se borró de acá: que no salga dos veces.
  const arrived = new Set(pages.flatMap((p) => p.results.map((t) => t.id)));
  const missing = matching(unsent, params).filter((t) => !arrived.has(t.id));
  if (missing.length === 0) return pages;
  const result = pages.map((p) => ({ ...p, results: [...p.results] }));
  for (const txn of missing) {
    const page = result.find((p) => p.results.some((t) => t.date <= txn.date));
    if (page) {
      page.results.splice(page.results.findIndex((t) => t.date <= txn.date), 0, txn);
      continue;
    }
    // Más viejo que todo lo cargado: si faltan páginas, su lugar todavía no se ve.
    const last = result[result.length - 1]!;
    if (!last.next) last.results.push(txn);
  }
  return result;
}

export function totalsWithUnsent(
  totals: TransactionTotals[],
  unsent: Unsent | null,
  params: TransactionListParams,
): TransactionTotals[] {
  if (!unsent) return totals;
  let result = totals;
  for (const t of matching(unsent, params)) {
    if (!result.some((r) => r.currency === t.currency)) {
      result = [...result, { currency: t.currency, income: '0.00', expenses: '0.00', savings: '0.00' }];
    }
    const amount = toNumber(t.amount);
    result = result.map((r) => {
      if (r.currency !== t.currency) return r;
      if (t.type === 'income') return { ...r, income: plus(r.income, amount) };
      if (t.savings_flow) return { ...r, savings: plus(r.savings, t.savings_flow === 'in' ? amount : -amount) };
      return t.type === 'expense' || t.category ? { ...r, expenses: plus(r.expenses, amount) } : r;
    });
  }
  return result;
}

export function periodWithUnsent(
  data: WalletPeriodSummary,
  unsent: Unsent | null,
  walletId: string,
): WalletPeriodSummary {
  if (!unsent) return data;
  const result = { ...data };
  for (const t of unsent.transactions) {
    const effect = effectOn(t, walletId);
    if (effect === 0 || t.date > data.date_before) continue;
    result.closing_balance = plus(result.closing_balance, effect);
    if (t.date < data.date_after) {
      result.opening_balance = plus(result.opening_balance, effect);
    } else {
      result.count += 1;
      if (effect > 0) result.inflows = plus(result.inflows, effect);
      else result.outflows = plus(result.outflows, -effect);
    }
  }
  return result;
}
