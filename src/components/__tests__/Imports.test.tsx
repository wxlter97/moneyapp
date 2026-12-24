import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { EmailImportLog } from '@/api/types';
import ConfirmImportScreen from '@/app/(app)/import/[id]';
import ImportsScreen from '@/app/(app)/imports';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({ id: 'a' }),
}));
jest.mock('@/components/ui/ModalHeader', () => ({ dismissModal: jest.fn(), ModalHeader: () => null }));
jest.mock('@/components/ProFeatureGate', () => ({
  ProFeatureGate: ({ children }: { children: React.ReactNode }) => children,
}));

const log = (over: Partial<EmailImportLog>): EmailImportLog => ({
  id: 'a', status: 'pending', bank_schema: 'bac', bank_name: 'BAC', wallet: 'w', raw_email_subject: '',
  extracted_amount: '12.50', extracted_merchant: 'UBER 881', extracted_date: '2026-12-20',
  resulting_transaction: null, error_message: '', suggested_category: 'c', suggested_category_name: 'Transporte',
  suggested_by: 'rule', needs_review: null, created_at: '2026-12-20T00:00:00Z', ...over,
});
let mockLogs: EmailImportLog[] = [];
let mockHasFeature = true;
const mockConfirmMany = jest.fn();
const mockConfirm = jest.fn();
const mockNone = { mutateAsync: jest.fn(), isPending: false };
jest.mock('@/api/queries', () => ({
  useEmailImportLogs: () => ({ data: mockLogs, refetch: jest.fn() }),
  useEmailImportLog: () => ({ data: mockLogs[0] }),
  useWallets: () => ({
    data: [{ id: 'w', name: 'Tarjeta', currency: 'USD', purpose: 'debt', kind: 'credit', current_balance: '0' }],
  }),
  useCategories: () => ({
    data: [{ id: 'c', name: 'Transporte', type: 'expense', icon: '', color: '', parent: null }],
  }),
  useHasFeature: () => mockHasFeature,
  useModuleDisabled: () => undefined,
  useConfirmManyImports: () => ({ mutateAsync: mockConfirmMany, isPending: false }),
  useConfirmEmailImport: () => ({ mutateAsync: mockConfirm, isPending: false }),
  useRejectEmailImport: () => mockNone,
  useClearFailedEmailImports: () => mockNone,
  useRotateInboundToken: () => mockNone,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockHasFeature = true;
  mockLogs = [
    log({}),
    log({ id: 'b', extracted_merchant: 'PIZZA' }),
    log({ id: 'd', extracted_merchant: 'RARO', needs_review: 'duplicate' }),
  ];
});

describe('Importaciones', () => {
  it('confirma juntas sólo las listas que siguen marcadas', async () => {
    mockConfirmMany.mockResolvedValue({ confirmed: ['a'], skipped: [] });
    await render(<ImportsScreen />);
    expect(screen.getByText('Confirmar todas (2)')).toBeTruthy();
    expect(screen.getByText(/Parece repetida/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Incluir PIZZA'));
    await fireEvent.press(screen.getByText('Confirmar 1'));
    expect(mockConfirmMany).toHaveBeenCalledWith([{ id: 'a', category: 'c' }]);
    await waitFor(() => expect(screen.getByText('1 confirmada.')).toBeTruthy());
  });

  it('dice cuántas quedaron sin confirmar', async () => {
    mockConfirmMany.mockResolvedValue({ confirmed: ['a'], skipped: ['b'] });
    await render(<ImportsScreen />);
    await fireEvent.press(screen.getByText('Confirmar todas (2)'));
    expect(await screen.findByText(/1 quedó por revisar/)).toBeTruthy();
  });

  it('se pueden ver una por una, y sin el plan no se ofrece el atajo', async () => {
    await render(<ImportsScreen />);
    await fireEvent.press(screen.getByText('Una por una'));
    expect(screen.queryByText('Listas para confirmar')).toBeNull();
    expect(screen.getAllByText('Rechazar')).toHaveLength(3);
    mockHasFeature = false;
    await render(<ImportsScreen />);
    expect(screen.queryByText('Listas para confirmar')).toBeNull();
    // Lo del atajo no depende de la importación por correo.
    mockLogs = [log({ bank_schema: null, bank_name: null })];
    await render(<ImportsScreen />);
    expect(screen.getByText('Listas para confirmar')).toBeTruthy();
  });
});

describe('Confirmar una', () => {
  it('puede guardar la regla con el nombre corregido', async () => {
    mockLogs = [log({ suggested_by: 'history' })];
    await render(<ConfirmImportScreen />);
    await fireEvent(screen.getByLabelText('Usar siempre esta categoría para este comercio'), 'valueChange', true);
    await fireEvent.changeText(screen.getByLabelText('Si el comercio dice'), 'Uber ');
    await fireEvent.press(screen.getByText('Confirmar e importar'));
    expect(mockConfirm).toHaveBeenCalledWith({
      id: 'a', input: expect.objectContaining({ category: 'c', rule_merchant: 'Uber' }),
    });
  });

  it('una repetida se guarda diciendo que es otra compra', async () => {
    mockLogs = [log({ needs_review: 'duplicate' })];
    await render(<ConfirmImportScreen />);
    await fireEvent.press(screen.getByText('Es otra compra, guardar'));
    expect(mockConfirm).toHaveBeenCalledWith({
      id: 'a', input: expect.objectContaining({ allow_duplicate: true }),
    });
  });

  it('en otra moneda pide el monto en vez de copiarlo', async () => {
    mockLogs = [log({ needs_review: 'currency', extracted_currency: 'EUR' })];
    await render(<ConfirmImportScreen />);
    expect(screen.getByText(/12\.50/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Confirmar e importar'));
    expect(mockConfirm).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Monto'), '13.60');
    await fireEvent.press(screen.getByText('Confirmar e importar'));
    expect(mockConfirm).toHaveBeenCalledWith({ id: 'a', input: expect.objectContaining({ amount: '13.60' }) });
  });

  it('no ofrece crear la regla que ya se aplicó', async () => {
    await render(<ConfirmImportScreen />);
    expect(screen.getByText('Por tu regla para este comercio')).toBeTruthy();
    expect(screen.queryByText(/Usar siempre/)).toBeNull();
  });
});
