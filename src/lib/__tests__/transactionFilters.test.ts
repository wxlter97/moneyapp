import type { Transaction } from '@/api/types';
import {
  activeFilters,
  cycleFlag,
  EMPTY_FILTERS,
  filtersToParams,
  matchesFilters,
  normalizeAmountText,
  type TransactionFilters,
} from '../transactionFilters';

const txn = (over: Partial<Transaction> = {}): Transaction =>
  ({
    id: 't', type: 'expense', amount: '45.90', wallet: 'w1', to_wallet: null, category: 'c1', tags: [],
    shares: [], source: 'manual', counts_toward_budget: true, is_refundable: false, is_refunded: false,
    refund_of: null, split_group: null, has_receipt: false, is_recurring: false, is_autopay: false, ...over,
  }) as Transaction;
const passes = (over: Partial<Transaction>, f: Partial<TransactionFilters>) =>
  matchesFilters(txn(over), { ...EMPTY_FILTERS, ...f });

it.each([
  ['45', '45'], ['45.', '45.'], ['.99', '.99'], ['$1,234.5', '1234.5'], ['1,234', '1234'],
  ['12,50', '12.50'], ['abc', null], ['', null], ['1.2.3', null],
])('normaliza el monto tecleado %s', (typed, expected) => {
  expect(normalizeAmountText(typed)).toBe(expected);
});

it('el monto coincide por una parte', () => {
  expect(passes({}, { amountText: '45.9' })).toBe(true);
  expect(passes({ amount: '145.99' }, { amountText: '45.9' })).toBe(true);
  expect(passes({ amount: '54.90' }, { amountText: '45.9' })).toBe(false);
  expect(passes({}, { amountText: 'abc' })).toBe(false);
});

it('varias carteras, contando la que recibe una transferencia', () => {
  expect(passes({ wallet: 'w2' }, { wallets: ['w1', 'w2'] })).toBe(true);
  expect(passes({ wallet: 'w3', to_wallet: 'w1' }, { wallets: ['w1'] })).toBe(true);
  expect(passes({ wallet: 'w3' }, { wallets: ['w1', 'w2'] })).toBe(false);
});

it('estados de reembolso', () => {
  const pending = { is_refundable: true };
  const done = { is_refundable: true, is_refunded: true };
  const refund = { type: 'income' as const, refund_of: 'x' };
  const table = { refundable: [1, 1, 0], pending: [1, 0, 0], refunded: [0, 1, 0], refund: [0, 0, 1] };
  for (const [key, expected] of Object.entries(table)) {
    const got = [pending, done, refund].map((o) => (passes(o, { refund: key as never }) ? 1 : 0));
    expect([key, got]).toEqual([key, expected]);
  }
  expect(passes({}, { refund: 'pending' })).toBe(false);
});

it('un ingreso no está ni dentro ni fuera de presupuesto', () => {
  expect(passes({ counts_toward_budget: false }, { flags: { off_budget: true } })).toBe(true);
  expect(passes({ type: 'income' }, { flags: { off_budget: true } })).toBe(false);
  expect(passes({ type: 'income' }, { flags: { off_budget: false } })).toBe(false);
});

it('una característica pasa por la tiene, no la tiene y da igual', () => {
  const yes = cycleFlag({}, 'has_receipt');
  const no = cycleFlag(yes, 'has_receipt');
  expect([yes, no, cycleFlag(no, 'has_receipt')]).toEqual([{ has_receipt: true }, { has_receipt: false }, {}]);
  expect(passes({ has_receipt: true }, { flags: yes })).toBe(true);
  expect(passes({ has_receipt: true }, { flags: no })).toBe(false);
});

it('manda al servidor sólo lo que está puesto, y cada filtro se quita por separado', () => {
  expect(filtersToParams(EMPTY_FILTERS)).toEqual({});
  const f: TransactionFilters = {
    ...EMPTY_FILTERS, wallets: ['w1', 'w2'], amountText: ' 45.9 ', refund: 'pending', flags: { is_shared: false },
  };
  expect(filtersToParams(f)).toEqual({ wallets: 'w1,w2', amount_text: '45.9', refund: 'pending', is_shared: false });
  const active = activeFilters(f, {
    wallets: [{ id: 'w1', name: 'BAC' }, { id: 'w2', name: 'Efectivo' }], categories: [], tags: [],
  });
  expect(active.map((a) => a.label)).toEqual([
    'Monto: 45.9', 'No reembolsadas', 'BAC', 'Efectivo', 'Sin dividir con personas',
  ]);
  expect(active[2].without.wallets).toEqual(['w2']);
  expect(active[4].without.flags).toEqual({});
});
