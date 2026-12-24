import { fireEvent, render, screen } from '@testing-library/react-native';

import { walletOption } from '@/api/queries/lookups';
import type { BudgetRow, Transaction, Wallet } from '@/api/types';
import { SavingsGoalsCard } from '@/components/SavingsGoalsCard';
import { SummaryTriple } from '@/components/SummaryTriple';
import { TransactionForm } from '@/components/TransactionForm';
import { breakdownByCategory, summarizeByType, totalsForCurrency } from '@/lib/transactions';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/lib/modal', () => ({ dismissModal: jest.fn() }));
jest.mock('@/components/ui/ModalHeader', () => ({ dismissModal: jest.fn(), ModalHeader: () => null }));
jest.mock('@/components/ParseTextField', () => ({ ParseTextField: () => null }));
jest.mock('@/components/ReceiptScanButton', () => ({ ReceiptScanButton: () => null }));
jest.mock('@/components/ReceiptField', () => ({ ReceiptField: () => null }));
jest.mock('@/components/TagPicker', () => ({ TagPicker: () => null }));
jest.mock('@/components/VoiceInputButton', () => ({ VoiceInputButton: () => null }));

const wallet = (over: Partial<Wallet>) =>
  ({ id: 'w', name: 'W', currency: 'USD', purpose: 'spending', kind: 'bank', current_balance: '0.00', ...over }) as Wallet;
const mockWallets = [
  wallet({ id: 'w1', name: 'Banco', current_balance: '1250.50', is_default: true }),
  wallet({ id: 'w2', name: 'Alcancía', current_balance: '300.00', purpose: 'savings' }),
];
const mockNone = { mutateAsync: jest.fn(), isPending: false };
jest.mock('@/api/queries', () => ({
  checkDuplicateTransaction: jest.fn(async () => []),
  useAIStatus: () => ({ data: undefined }),
  useCardProducts: () => ({ data: [] }),
  useLoyaltyMerchants: () => ({ data: [] }),
  useCategories: () => ({
    data: [{ id: 'c1', name: 'Mi ahorro', type: 'expense', icon: '', color: '', parent: null, is_savings: true, usage_count: 1 }],
    isLoading: false,
  }),
  useConfirmEmailImport: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCreateTransaction: () => mockNone,
  useDeleteTransaction: () => mockNone,
  useHasFeature: () => false,
  useRegisterRefund: () => mockNone,
  useTransaction: () => ({ data: undefined, isLoading: false }),
  useUpdateTransaction: () => mockNone,
  useUploadReceipt: () => mockNone,
  useWallets: () => ({ data: mockWallets, isLoading: false }),
}));

const txn = (over: Partial<Transaction>): Transaction =>
  ({ id: 't', type: 'expense', amount: '10.00', currency: 'USD', category: 'c', savings_flow: null, ...over }) as Transaction;
const month = [
  txn({ type: 'income', amount: '1000.00', category: 'pay' }),
  txn({ amount: '300.00', category: 'food' }),
  txn({ amount: '100.00', category: 'save', savings_flow: 'in' }),
  txn({ type: 'transfer', amount: '60.00', category: null, savings_flow: 'in' }),
  txn({ type: 'transfer', amount: '10.00', category: null, savings_flow: 'out' }),
  txn({ type: 'transfer', amount: '5.00', category: null }),
];

it('los totales del mes separan el ahorro, igual que el servidor', () => {
  expect(summarizeByType(month)).toEqual({ income: 1000, expenses: 300, net: 700, savings: 150 });
  const rows = breakdownByCategory(month, 'USD');
  expect(rows.map((r) => [r.category, r.expenses, r.savings])).toEqual([
    ['pay', 0, 0], ['food', 300, 0], ['save', 0, 100], [null, 0, 50],
  ]);
  const server = [{ currency: 'USD', income: '1000.00', expenses: '300.00', savings: '150.00' }];
  expect(totalsForCurrency(server, 'USD', [month[2]])).toEqual({ income: 1000, expenses: 300, net: 700, savings: 50 });
});

it('el resumen sólo habla de ahorro si lo hay', async () => {
  await render(<SummaryTriple income={10} expenses={5} savings={0} />);
  expect(screen.queryByText('Ahorraste')).toBeNull();
  await render(<SummaryTriple income={10} expenses={5} savings={3} />);
  expect(screen.getByText('Ahorraste')).toBeTruthy();
});

it('superar la meta de ahorro se celebra, no se avisa', async () => {
  const row = (over: Partial<BudgetRow>) =>
    ({ category: 'c1', category_name: 'Viaje', budgeted: '100.00', spent: '150.00', remaining: '-50.00', provision: '0.00', is_savings: true, ...over }) as BudgetRow;
  await render(
    <SavingsGoalsCard
      rows={[row({}), row({ category: 'c2', category_name: 'Casa', spent: '40.00' })]}
      currency="USD" from="2026-12-01" to="2026-12-31"
    />,
  );
  expect(screen.getByText(/Meta cumplida/)).toBeTruthy();
  expect(screen.getByText(/Te faltan/)).toBeTruthy();
  expect(screen.queryByText(/Te pasaste/)).toBeNull();
});

it('cada cartera se ofrece con su saldo, salvo con los montos ocultos', () => {
  expect(walletOption(mockWallets[0]).detail).toMatch(/1,250\.50/);
  expect(walletOption(mockWallets[0], true).detail).toBe('••••••');
  const card = walletOption(wallet({ kind: 'credit', purpose: 'debt', current_balance: '-80.00' }));
  expect(card).toMatchObject({ detail: expect.stringMatching(/^Debés .*80\.00/), detailTone: 'expense' });
});

it('un gasto en una categoría de ahorro se puede pasar a la cartera de ahorro', async () => {
  await render(
    <TransactionForm
      prefill={{ type: 'expense', amount: '20.00', categoryId: 'c1', walletId: 'w1', toWalletId: null, date: '2026-12-01', note: '' } as never}
    />,
  );
  expect(screen.queryByText('Alcancía')).toBeNull();
  await fireEvent.press(await screen.findByText('Pasarlo a mi ahorro'));
  expect(await screen.findByText('Alcancía')).toBeTruthy();
  expect(screen.getByText(/300\.00/)).toBeTruthy();
  expect(screen.queryByText('Pasarlo a mi ahorro')).toBeNull();
});
