import { act, render, screen } from '@testing-library/react-native';
import { AppState, Text, type AppStateStatus } from 'react-native';

import { AppLockGate } from '@/components/security/AppLockGate';
import { useSecurityStore } from '@/store/security';

const mockAuth = jest.fn();
jest.mock('@/lib/security/biometrics', () => ({
  isBiometricAvailable: () => Promise.resolve(true),
  authenticateWithBiometrics: () => mockAuth(),
}));
jest.mock('react-native-screens', () => ({
  FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children,
}));

let listeners: ((s: AppStateStatus) => void)[] = [];
async function go(state: AppStateStatus) {
  AppState.currentState = state;
  await act(async () => listeners.forEach((l) => l(state)));
}
const gate = (
  <AppLockGate>
    <Text>Datos</Text>
  </AppLockGate>
);

beforeEach(() => {
  listeners = [];
  mockAuth.mockReset().mockResolvedValue(true);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    listeners.push(fn as (s: AppStateStatus) => void);
    return { remove: () => void (listeners = listeners.filter((l) => l !== fn)) } as never;
  });
  AppState.currentState = 'active';
  useSecurityStore.setState({ enabled: true, biometricEnabled: true, hydrated: true });
});

it('pide Face ID sola al abrir la app', async () => {
  await render(gate);
  await act(async () => {});
  expect(mockAuth).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('porksupuesto bloqueado')).toBeNull();
});

it('al volver espera a que la app esté activa para pedir Face ID', async () => {
  await render(gate);
  await act(async () => {});
  mockAuth.mockClear();
  await go('inactive');
  expect(screen.getByTestId('privacy-cover')).toBeTruthy();
  await go('background');
  expect(screen.getByText('porksupuesto bloqueado')).toBeTruthy();
  await go('inactive');
  expect(mockAuth).not.toHaveBeenCalled();
  await go('active');
  expect(mockAuth).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('porksupuesto bloqueado')).toBeNull();
});

it('si se cancela no vuelve a pedirla sola: queda el PIN', async () => {
  mockAuth.mockResolvedValue(false);
  await render(gate);
  await act(async () => {});
  await go('inactive');
  await go('active');
  expect(mockAuth).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Reintentar Face ID')).toBeTruthy();
});

it('un aviso del sistema no bloquea la app', async () => {
  useSecurityStore.setState({ biometricEnabled: false });
  useSecurityStore.setState({ enabled: false });
  await render(gate);
  await act(async () => useSecurityStore.setState({ enabled: true }));
  await go('inactive');
  await go('active');
  expect(screen.queryByText('porksupuesto bloqueado')).toBeNull();
  expect(screen.queryByTestId('privacy-cover')).toBeNull();
});
