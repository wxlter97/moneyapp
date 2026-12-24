import type { BudgetReport, Category, DashboardSummary, Transaction, Wallet } from '@/api/types';
import {
  budgetWithUnsent,
  buildUnsent,
  listWithUnsent,
  netWorthWithUnsent,
  pagesWithUnsent,
  periodWithUnsent,
  summaryWithUnsent,
  totalsWithUnsent,
  walletWithUnsent,
} from '@/lib/unsent';
import type { OutboxItem } from '@/store/outbox';

const wallet = (id: string, over: Partial<Wallet> = {}) =>
  ({
    id, currency: 'USD', purpose: 'spending', parent: null, current_balance: '100.00',
    aggregated_balance: '100.00', available_credit: null, progress_pct: null, goal_amount: null,
    counts_toward_net_worth: true, ...over,
  }) as Wallet;
const category = (id: string, over: Partial<Category> = {}) =>
  ({ id, name: id, type: 'expense', parent: 'grupo', is_savings: false, ...over }) as Category;
const item = (id: string, input: Partial<OutboxItem['input']> = {}, over: Partial<OutboxItem> = {}): OutboxItem => ({
  id, userId: 1, workspaceId: 'ws',
  input: { type: 'expense', wallet: 'banco', category: 'comida', amount: '10.00', date: '2026-12-10', ...input },
  ...over,
});

const banco = wallet('banco', { parent: 'todo', available_credit: '40.00' });
const todo = wallet('todo', { current_balance: '0.00' });
const ahorro = wallet('ahorro', { purpose: 'savings', goal_amount: '200.00', progress_pct: 0.5 });
const euros = wallet('euros', { currency: 'EUR' });
const wallets = [banco, todo, ahorro, euros];
const categories = [
  category('grupo', { parent: null }),
  category('comida'),
  category('ropa'),
  category('sueldo', { type: 'income' }),
];
const unsent = (...items: OutboxItem[]) =>
  buildUnsent(items, wallets, categories, [{ id: 'r', currency: 'EUR', rate_to_base: '2', updated_at: '' }], 'USD');

const row = (over = {}) => ({
  category: 'comida', category_name: 'comida', budgeted: '50.00', spent: '20.00', remaining: '30.00',
  provision: '0.00', is_savings: false, ...over,
});
const report = {
  period_start: '2026-12-01', period_end: '2026-12-31', base_currency: 'USD',
  rows: [row()],
  groups: [{ group: 'grupo', group_name: 'grupo', is_savings: false, budgeted: '50.00', spent: '20.00', remaining: '30.00', rows: [row()] }],
  totals: { budgeted: '50.00', spent: '20.00', remaining: '30.00' },
  savings: { budgeted: '0.00', spent: '0.00', remaining: '0.00' },
} as BudgetReport;
const summary = {
  month: { year: 2026, month: 12, income: '500.00', expenses: '100.00', net: '400.00', savings: '0.00' },
  net_worth: '1000.00', base_currency: 'USD', pending_email_imports: 0,
  top_expense_categories: [{ category: 'comida', category_name: 'comida', spent: '20.00' }],
} as DashboardSummary;

it('sin nada pendiente devuelve lo mismo que recibió', () => {
  expect(walletWithUnsent(banco, null)).toBe(banco);
  expect(budgetWithUnsent(report, null)).toBe(report);
  expect(summaryWithUnsent(summary, null)).toBe(summary);
});

it('baja el saldo de la cartera y el de la que la agrupa', () => {
  const u = unsent(item('a'), item('b', { type: 'income', category: 'sueldo', amount: '3.00' }));
  expect(walletWithUnsent(banco, u)).toMatchObject({ current_balance: '93.00', aggregated_balance: '93.00', available_credit: '33.00' });
  expect(walletWithUnsent(todo, u)).toMatchObject({ current_balance: '0.00', aggregated_balance: '93.00' });
  expect(walletWithUnsent(euros, u)).toBe(euros);
});

it('una transferencia a un ahorro mueve las dos y no es un gasto', () => {
  const u = unsent(item('a', { type: 'transfer', to_wallet: 'ahorro', category: null }));
  expect(walletWithUnsent(banco, u).current_balance).toBe('90.00');
  expect(walletWithUnsent(ahorro, u)).toMatchObject({ current_balance: '110.00', progress_pct: 0.55 });
  expect(summaryWithUnsent(summary, u).month).toMatchObject({ expenses: '100.00', savings: '10.00' });
  expect(budgetWithUnsent(report, u)).toBe(report);
});

it('lo que el servidor rechazó no cuenta', () => {
  expect(unsent(item('a', {}, { error: 'no' })).transactions).toEqual([]);
});

it('suma al presupuesto del período, en su grupo y con la tasa de cambio', () => {
  const u = unsent(
    item('a'),
    item('b', { wallet: 'euros', category: 'ropa', amount: '4.00' }),
    item('fuera', { date: '2027-01-01' }),
    item('aparte', { counts_toward_budget: false }),
  );
  const result = budgetWithUnsent(report, u);
  expect(result.totals).toEqual({ budgeted: '50.00', spent: '38.00', remaining: '12.00' });
  expect(result.rows.map((r) => [r.category, r.spent, r.remaining])).toEqual([
    ['comida', '30.00', '20.00'],
    ['ropa', '8.00', '-8.00'],
  ]);
  expect(result.groups).toHaveLength(1);
  expect(result.groups[0]).toMatchObject({ spent: '38.00', remaining: '12.00' });
  expect(report.groups[0]!.rows).toHaveLength(1);
});

it('suma al resumen del mes y al patrimonio', () => {
  const u = unsent(item('a', { amount: '30.00', category: 'ropa' }), item('viejo', { date: '2026-11-30' }));
  const result = summaryWithUnsent(summary, u);
  expect(result.month).toMatchObject({ expenses: '130.00', net: '370.00' });
  expect(result.net_worth).toBe('960.00');
  expect(result.top_expense_categories.map((r) => r.category)).toEqual(['ropa', 'comida']);
  const net = netWorthWithUnsent(
    { net: '10.00', base_currency: 'USD', by_purpose: { spending: '10.00', savings: '0.00', debt: '0.00', asset: '0.00' } }, u,
  );
  expect(net).toMatchObject({ net: '-30.00', by_purpose: { spending: '-30.00' } });
});

describe('listas', () => {
  const txn = (id: string, date: string) => ({ id, date }) as Transaction;
  const ids = (list: Transaction[]) => list.map((t) => t.id);
  const server = [txn('n', '2026-12-12'), txn('m', '2026-12-10'), txn('v', '2026-12-01')];

  it('lo pone en su día, una sola vez, y respeta el filtro', () => {
    const u = unsent(item('a'), item('m'));
    expect(ids(listWithUnsent(server, u, {}))).toEqual(['n', 'a', 'm', 'v']);
    expect(ids(listWithUnsent(server, u, { wallet: 'euros' }))).toEqual(['n', 'm', 'v']);
    expect(ids(listWithUnsent(server, u, { date_after: '2026-12-11' }))).toEqual(['n', 'm', 'v']);
    expect(ids(listWithUnsent(server, u, { search: 'x' }))).toEqual(['n', 'm', 'v']);
    expect(ids(listWithUnsent([], u, {}))).toEqual(['m', 'a']);
  });

  it('por páginas, espera a que se cargue la que le toca', () => {
    const page = (results: Transaction[], next: string | null) => ({ count: 3, next, previous: null, results });
    const u = unsent(item('a', { date: '2026-12-05' }));
    const first = page(server.slice(0, 2), 'x');
    expect(pagesWithUnsent([first], u, {}).flatMap((p) => ids(p.results))).toEqual(['n', 'm']);
    expect(pagesWithUnsent([first, page(server.slice(2), null)], u, {}).flatMap((p) => ids(p.results)))
      .toEqual(['n', 'm', 'a', 'v']);
  });

  it('suma a los totales y al extracto de la cartera', () => {
    const u = unsent(item('a'), item('antes', { date: '2026-11-30', amount: '1.00' }));
    expect(totalsWithUnsent([], u, { category: 'comida', date_after: '2026-12-01' }))
      .toEqual([{ currency: 'USD', income: '0.00', expenses: '10.00', savings: '0.00' }]);
    const period = {
      date_after: '2026-12-01', date_before: '2026-12-31', opening_balance: '100.00', inflows: '0.00',
      outflows: '5.00', closing_balance: '95.00', count: 1,
      previous: { date_after: '', date_before: '', inflows: '0', outflows: '0' },
    };
    expect(periodWithUnsent(period, u, 'banco')).toMatchObject({
      opening_balance: '99.00', outflows: '15.00', closing_balance: '84.00', count: 2,
    });
  });
});
