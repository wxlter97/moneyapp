import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AxiosError } from 'axios';

import type { EmailImportLog } from '@/api/types';
import ConfirmImportScreen from '@/app/(app)/import/[id]';
import ImportsScreen from '@/app/(app)/imports';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({ id: 'a' }),
}));
jest.mock('@/components/ui/ModalHeader', () => ({ dismissModal: jest.fn(), ModalHeader: () => null }));
jest.mock('@/api/queries/lookups', () => ({
  ...jest.requireActual('@/api/queries/lookups'),
  useAssignableWallets: () => ({ data: mockWallets, query: { data: mockWallets, isLoading: false } }),
}));
jest.mock('@/components/ReceiptField', () => ({ ReceiptField: () => null }));
jest.mock('@/components/TagPicker', () => ({ TagPicker: () => null }));
jest.mock('@/components/ProFeatureGate', () => ({
  ProFeatureGate: ({ children }: { children: React.ReactNode }) => children,
}));

const log = (over: Partial<EmailImportLog>): EmailImportLog => ({
  id: 'a', status: 'pending', bank_schema: 'bac', bank_name: 'BAC', wallet: 'w', raw_email_subject: '',
  extracted_amount: '12.50', extracted_merchant: 'UBER 881', extracted_date: '2026-12-20',
  resulting_transaction: null, error_message: '', suggested_category: 'c', suggested_category_name: 'Transporte',
  suggested_by: 'rule', needs_review: null, created_at: '2026-12-20T00:00:00Z', ...over,
});
const transfer = log({
  extracted_merchant: 'ANDA PAGO', suggested_category: null, suggested_category_name: null,
  suggested_transfer: { to_wallet: 'h', to_wallet_name: 'Apartamento', category: 'c', category_name: 'Transporte' },
});
const mockWallets = [
  { id: 'w', name: 'Tarjeta', currency: 'USD', purpose: 'debt', kind: 'credit', current_balance: '0' },
  { id: 'h', name: 'Apartamento', currency: 'USD', purpose: 'spending', kind: 'bank', current_balance: '0' },
];
const mockCreate = jest.fn();
let mockLogs: EmailImportLog[] = [];
let mockHasFeature = true;
const mockConfirmMany = jest.fn();
const mockUndo = jest.fn();
const mockConfirm = jest.fn();
const mockNone = { mutateAsync: jest.fn(), isPending: false };
jest.mock('@/api/queries', () => ({
  useEmailImportLogs: () => ({ data: mockLogs, refetch: jest.fn() }),
  useEmailImportLog: () => ({ data: mockLogs[0] }),
  useWallets: () => ({ data: mockWallets }),
  checkDuplicateTransaction: jest.fn(async () => []),
  useCardProducts: () => ({ data: [] }),
  useLoyaltyMerchants: () => ({ data: [] }),
  useCreateTransaction: () => ({ mutateAsync: mockCreate, isPending: false }),
  useDeleteTransaction: () => mockNone,
  useRegisterRefund: () => mockNone,
  useTransaction: () => ({ data: undefined, isLoading: false }),
  useUpdateTransaction: () => mockNone,
  useUploadReceipt: () => mockNone,
  useCategories: () => ({
    data: [{ id: 'c', name: 'Transporte', type: 'expense', icon: '', color: '', parent: null }],
  }),
  useHasFeature: () => mockHasFeature,
  useModuleDisabled: () => undefined,
  useConfirmManyImports: () => ({ mutateAsync: mockConfirmMany, isPending: false }),
  useConfirmEmailImport: () => ({ mutateAsync: mockConfirm, isPending: false }),
  useRejectEmailImport: () => mockNone,
  useUndoEmailImport: () => ({ mutateAsync: mockUndo, isPending: false }),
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

  it('una transferencia dice a dónde va y se confirma como tal', async () => {
    mockLogs = [transfer];
    mockConfirmMany.mockResolvedValue({ confirmed: ['a'], skipped: [] });
    await render(<ImportsScreen />);
    expect(screen.getByText(/Tarjeta → Apartamento · Transporte/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Confirmar 1'));
    expect(mockConfirmMany).toHaveBeenCalledWith([{ id: 'a', category: 'c', to_wallet: 'h' }]);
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
  const sent = () => mockConfirm.mock.calls[0][0].input;

  beforeEach(() => mockConfirm.mockResolvedValue({ resulting_transaction: 't' }));

  it('abre el formulario completo, ya lleno', async () => {
    await render(<ConfirmImportScreen />);
    expect(screen.getByText('Transfer.')).toBeTruthy();
    expect(screen.getByText('Más detalles')).toBeTruthy();
    expect(screen.getByText('Por tu regla para este comercio')).toBeTruthy();
    await fireEvent.press(screen.getByText('Guardar'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      type: 'expense', category: 'c', wallet: 'w', amount: '12.50', date: '2026-12-20', description: 'UBER 881',
    });
    expect(sent()).not.toHaveProperty('rule_merchant');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('se puede pasar a transferencia y guardar la regla con el nombre corregido', async () => {
    await render(<ConfirmImportScreen />);
    await fireEvent.press(screen.getByText('Transfer.'));
    await fireEvent.press(screen.getByText('A'));
    await fireEvent.press(screen.getByText('Apartamento'));
    expect(screen.getByText('Transferir siempre a Apartamento lo de este comercio')).toBeTruthy();
    await fireEvent(screen.getByLabelText('Hacer siempre lo mismo con este comercio'), 'valueChange', true);
    await fireEvent.changeText(screen.getByLabelText('Si el comercio dice'), 'Uber ');
    await fireEvent.press(screen.getByLabelText(/^Solo si es de .*12\.50/));
    await fireEvent.press(screen.getByText('Guardar'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      type: 'transfer', wallet: 'w', to_wallet: 'h', category: null, rule_merchant: 'Uber',
      rule_same_amount: true, rule_same_wallet: false,
    });
  });

  it('la regla puede ser de una sola tarjeta, en cualquier comercio', async () => {
    mockLogs = [log({ suggested_by: null, suggested_category: null, extracted_last4: '2222' })];
    await render(<ConfirmImportScreen />);
    await fireEvent.press(screen.getByText('Transfer.'));
    await fireEvent.press(screen.getByText('A'));
    await fireEvent.press(screen.getByText('Apartamento'));
    await fireEvent(screen.getByLabelText('Hacer siempre lo mismo con este comercio'), 'valueChange', true);
    await fireEvent.press(screen.getByLabelText(/^Solo si se paga con la tarjeta ···· 2222/));
    await fireEvent.changeText(screen.getByLabelText('Si el comercio dice'), '');
    expect(screen.getByText('Transferir siempre a Apartamento todo lo de esta tarjeta')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Registrar las próximas sin preguntarme'));
    await fireEvent.press(screen.getByText('Guardar'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      rule_merchant: '', rule_same_card: true, rule_auto_confirm: true,
    });
  });

  it('con una regla que transfiere, ya viene como transferencia', async () => {
    mockLogs = [transfer];
    await render(<ConfirmImportScreen />);
    expect(screen.getByText('Por tu regla para este comercio')).toBeTruthy();
    await fireEvent.press(screen.getByText('Guardar'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(sent()).toMatchObject({ type: 'transfer', to_wallet: 'h', category: 'c' });
  });

  it('una repetida se guarda sólo si se confirma, aunque el aviso venga del servidor', async () => {
    mockConfirm.mockRejectedValueOnce(
      new AxiosError('x', undefined, undefined, undefined, { status: 409, data: {} } as never),
    );
    await render(<ConfirmImportScreen />);
    await fireEvent.press(screen.getByText('Guardar'));
    await fireEvent.press(await screen.findByText('Guardar igual'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(2));
    expect(mockConfirm.mock.calls[0][0].input).not.toHaveProperty('allow_duplicate');
    expect(mockConfirm.mock.calls[1][0].input).toMatchObject({ allow_duplicate: true });
  });

  it('en otra moneda pide el monto en vez de copiarlo', async () => {
    mockLogs = [log({ needs_review: 'currency', extracted_currency: 'EUR' })];
    await render(<ConfirmImportScreen />);
    expect(screen.getByText(/12\.50/)).toBeTruthy();
    expect(screen.getByText('Falta el monto.')).toBeTruthy();
  });

  it('una que se registró sola se puede deshacer', async () => {
    mockLogs = [log({ status: 'confirmed', auto_registered: true, resulting_transaction: 't' })];
    await render(<ConfirmImportScreen />);
    expect(screen.getByText('Ver movimiento')).toBeTruthy();
    await fireEvent.press(screen.getByText('Deshacer'));
    expect(mockUndo).toHaveBeenCalledWith('a');
  });

  it('una ya revisada no se puede volver a confirmar', async () => {
    mockLogs = [log({ status: 'confirmed' })];
    await render(<ConfirmImportScreen />);
    expect(screen.getByText('Esta importación ya se revisó.')).toBeTruthy();
    expect(screen.queryByText('Guardar')).toBeNull();
  });
});
