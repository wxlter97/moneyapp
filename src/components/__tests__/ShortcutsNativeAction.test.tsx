import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ShortcutsScreen from '@/screens/ShortcutsScreen';
import type { PersonalAccessToken, Wallet } from '@/api/types';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('@/config', () => ({ config: { apiUrl: 'https://api.example.com/api/v1' } }));

const mockShare = jest.fn(async (..._args: unknown[]) => {});
const mockWrite = jest.fn();
jest.mock('expo-sharing', () => ({ shareAsync: (...args: unknown[]) => mockShare(...args) }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
    create() {}
    write(...args: unknown[]) {
      mockWrite(...args);
    }
  },
}));

// El módulo nativo: guarda en memoria lo que en el iPhone va al llavero.
const mockStore = { json: null as string | null, ok: true, waiting: 0 };
const mockAsk = jest.fn(async () => true);
jest.mock('@/lib/notifications', () => ({ askNotificationPermission: () => mockAsk() }));
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    read: () => mockStore.json,
    pending: async () => mockStore.waiting,
    flush: async () => {
      const sent = mockStore.waiting;
      mockStore.waiting = 0;
      return sent;
    },
    write: (json: string | null) => {
      if (mockStore.ok) mockStore.json = json;
      return mockStore.ok;
    },
  }),
}));

const mockCreate = jest.fn();
const mockDelete = jest.fn();
const mockTokens = { data: [] as PersonalAccessToken[] };
const mockWallets = [{ id: 'w-1', name: 'Crédito', purpose: 'spending' }] as unknown as Wallet[];

jest.mock('@/api/queries', () => ({
  usePersonalTokens: () => ({ ...mockTokens, isLoading: false, isFetching: false, refetch: jest.fn() }),
  useWallets: () => ({ data: mockWallets, isLoading: false }),
  useCreatePersonalToken: () => ({ mutateAsync: mockCreate, isPending: false }),
  useDeletePersonalToken: () => ({ mutateAsync: mockDelete, isPending: false }),
  useHasFeature: () => true,
}));
jest.mock('@/store/workspace', () => ({
  useWorkspaceStore: (pick: (s: { activeId: string }) => unknown) => pick({ activeId: 'ws-1' }),
  getActiveWorkspaceId: () => 'ws-1',
}));

const TOKEN = {
  id: 'tok-1',
  name: 'Acción de Atajos',
  prefix: 'bt_live_abc',
  wallet: 'w-1',
  wallet_name: 'Crédito',
  token: null,
  last_used_at: null,
  created_at: '2026-01-01T00:00:00Z',
} as PersonalAccessToken;

describe('ShortcutsScreen con la acción de la app', () => {
  beforeEach(() => {
    mockStore.json = null;
    mockStore.ok = true;
    mockTokens.data = [];
    mockDelete.mockReset().mockResolvedValue(undefined);
    mockCreate.mockReset().mockImplementation(async () => {
      mockTokens.data = [TOKEN];
      return { ...TOKEN, token: 'bt_live_secreto' };
    });
  });

  it('activa y desactiva una cartera sin mostrar el token', async () => {
    await render(<ShortcutsScreen />);
    expect(screen.queryByText('Generar uno nuevo')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: /^Activar Crédito/ }));
    const off = await screen.findByRole('button', { name: /^Desactivar Crédito/ });
    expect(JSON.parse(mockStore.json!)).toEqual({
      url: 'https://api.example.com/api/v1/quick-add/',
      wallets: [
        { id: 'w-1', name: 'Crédito', token: 'bt_live_secreto', tokenId: 'tok-1', workspaceId: 'ws-1' },
      ],
    });
    expect(screen.queryByText('bt_live_secreto')).toBeNull();

    await fireEvent.press(off);
    await waitFor(() => expect(mockStore.json).toBeNull());
    expect(mockDelete).toHaveBeenCalledWith('tok-1');
  });

  it('si el token se revocó desde otro lado, aparece para activar de nuevo', async () => {
    mockStore.json = JSON.stringify({ url: 'x', wallets: [{ id: 'w-1', tokenId: 'viejo' }] });
    await render(<ShortcutsScreen />);
    expect(screen.getByRole('button', { name: /^Activar Crédito/ })).toBeTruthy();
  });

  it('ofrece el atajo armado recién cuando hay una cartera activa', async () => {
    await render(<ShortcutsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Agregar a Atajos/ }));
    expect(mockShare).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: /^Activar Crédito/ }));
    await screen.findByRole('button', { name: /^Desactivar Crédito/ });
    await fireEvent.press(screen.getByRole('button', { name: /^Agregar a Atajos/ }));
    await waitFor(() =>
      expect(mockShare).toHaveBeenCalledWith('cache/Registrar pago.shortcut', {
        UTI: 'com.apple.shortcut',
      }),
    );
    // «AEA1»: el archivo firmado; sin firma el iPhone no lo importa.
    expect(atob((mockWrite.mock.calls[0][0] as string).slice(0, 8)).slice(0, 4)).toBe('AEA1');
  });

  it('muestra los pagos que quedaron sin enviar y los envía', async () => {
    mockStore.waiting = 2;
    await render(<ShortcutsScreen />);
    expect(await screen.findByText('2 pagos sin enviar')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Enviar ahora/ }));
    await waitFor(() => expect(screen.queryByText('2 pagos sin enviar')).toBeNull());
  });

  it('si no se puede guardar en el iPhone, revoca el token recién creado', async () => {
    mockStore.ok = false;
    await render(<ShortcutsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Activar Crédito/ }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('tok-1'));
  });
});
