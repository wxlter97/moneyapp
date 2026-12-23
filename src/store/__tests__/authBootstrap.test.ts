import { AxiosError } from 'axios';

import * as authApi from '@/api/auth';
import { loadTokens } from '@/api/client';
import { asyncKVStorage } from '@/store/kvStorage';
import { useAuthStore } from '@/store/auth';

jest.mock('@/api/auth');
jest.mock('@/api/client', () => ({ loadTokens: jest.fn(), registerAuthFailureHandler: jest.fn() }));
jest.mock('@/api/resources', () => ({ pushDevices: {} }));
jest.mock('@/lib/notifications', () => ({ getCachedPushDevice: () => null, clearCachedPushDevice: jest.fn() }));
jest.mock('@/lib/queryClient', () => ({ queryClient: { clear: jest.fn() } }));
jest.mock('@/store/kvStorage', () => {
  const data: Record<string, string> = {};
  return {
    asyncKVStorage: {
      getItem: async (k: string) => data[k] ?? null,
      setItem: async (k: string, v: string) => void (data[k] = v),
      removeItem: async (k: string) => void delete data[k],
    },
  };
});

const user = { id: '1', username: 'ana' } as unknown as Awaited<ReturnType<typeof authApi.me>>;
const me = authApi.me as jest.Mock;

describe('arranque de la sesión', () => {
  beforeEach(async () => {
    (loadTokens as jest.Mock).mockResolvedValue({ access: 'a', refresh: 'r' });
    await asyncKVStorage.setItem('budget.user', JSON.stringify(user));
    useAuthStore.setState({ status: 'loading', user: null });
  });

  it('sin internet entra con el usuario guardado, no al login', async () => {
    me.mockRejectedValue(new AxiosError('Network Error', AxiosError.ERR_NETWORK));
    await useAuthStore.getState().bootstrap();
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user: { username: 'ana' } });
  });

  it('si el servidor rechaza la sesión, sale y olvida al usuario', async () => {
    me.mockRejectedValue(
      new AxiosError('401', undefined, undefined, undefined, { status: 401 } as never),
    );
    await useAuthStore.getState().bootstrap();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(await asyncKVStorage.getItem('budget.user')).toBeNull();
  });

  it('cerrar sesión borra los datos guardados y no vuelve a entrar sola', async () => {
    let finish: (u: typeof user) => void = () => {};
    me.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const boot = useAuthStore.getState().bootstrap();
    await new Promise((r) => setTimeout(r, 0));
    await useAuthStore.getState().signOut();
    finish(user);
    await boot;
    expect(useAuthStore.getState().status).toBe('anonymous');
    const { queryClient } = jest.requireMock('@/lib/queryClient');
    expect(queryClient.clear).toHaveBeenCalled();
  });
});
