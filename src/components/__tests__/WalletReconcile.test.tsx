import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { Reconciliation } from '@/api/types';
import WalletReconcileScreen from '@/app/(app)/wallet-reconcile';

const mockReconcile = jest.fn();
let mockWallet: Record<string, unknown>;

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => ({ wallet: 'w1' }),
}));
jest.mock('@/api/queries', () => ({
  useWallet: () => ({ data: mockWallet }),
  useWallets: () => ({ data: [mockWallet, { id: 'banco', name: 'Banco', kind: 'bank' }] }),
  useReconcile: (_id: string, balance: string) => ({ data: balance ? mockReconcile(balance) : undefined }),
}));
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children }: { children: unknown }) => children }));
jest.mock('@/components/ui/ModalHeader', () => ({ ModalHeader: () => null }));
jest.mock('@/components/ui/FormScroll', () => ({ FormScroll: ({ children }: { children: unknown }) => children }));

const result = (over: Partial<Reconciliation>): Reconciliation => ({
  recorded: '100.00', difference: '0.00', installments_not_due: '0.00', candidates: [], ...over,
});

async function type(digits: string) {
  await render(<WalletReconcileScreen />);
  await fireEvent.changeText(screen.getByDisplayValue('0.00'), digits);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockWallet = { id: 'w1', name: 'BAC', kind: 'bank', purpose: 'spending', currency: 'USD' };
});

it('no pregunta nada hasta que se escribe un saldo, y dice si cuadra', async () => {
  mockReconcile.mockReturnValue(result({}));
  await type('10000');
  expect(mockReconcile).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByText('Cuadra')).toBeTruthy());
  expect(mockReconcile).toHaveBeenCalledWith('100.00');
});

it('muestra qué lo puede explicar y ofrece registrar la diferencia', async () => {
  mockReconcile.mockReturnValue(
    result({
      difference: '-15.00',
      candidates: [
        { reason: 'pending_import', id: 'i1', description: 'Uber', date: '2026-12-20', amount: '15.00', type: 'expense', wallet_name: 'BAC', exact: true },
        { reason: 'other_wallet', id: 't1', description: 'Café', date: '2026-12-20', amount: '15.00', type: 'expense', wallet_name: 'Efectivo', exact: true },
      ],
    }),
  );
  await type('8500');
  await waitFor(() => expect(screen.getByText('Uber')).toBeTruthy());
  await fireEvent.press(screen.getByText('Uber'));
  expect(router.push).toHaveBeenLastCalledWith('/import/i1');
  await fireEvent.press(screen.getByText('Café'));
  expect(router.push).toHaveBeenLastCalledWith('/transaction/t1');
  await fireEvent.press(screen.getByText(/Registrar ajuste/));
  expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('prefillType=expense&prefillWallet=w1&prefillAmount=15.00'));
});

it('en una tarjeta se escribe lo que se debe, y deber menos es un pago que faltó', async () => {
  mockWallet = { ...mockWallet, kind: 'credit', purpose: 'debt' };
  mockReconcile.mockReturnValue(result({ recorded: '-100.00', difference: '20.00' }));
  await type('8000');
  await waitFor(() => expect(mockReconcile).toHaveBeenCalledWith('-80.00'));
  await fireEvent.press(screen.getByText(/Registrar un pago/));
  expect(router.push).toHaveBeenLastCalledWith(
    expect.stringContaining('prefillType=transfer&prefillWallet=banco&prefillToWallet=w1&prefillAmount=20.00'),
  );
});
