import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { LockScreen } from '@/components/security/LockScreen';
import { pinStore } from '@/lib/security/pin';

jest.mock('@/store/auth', () => ({ useAuthStore: () => jest.fn() }));
jest.mock('@/lib/security/biometrics', () => ({ authenticateWithBiometrics: jest.fn() }));
jest.mock('@/lib/security/pin', () => ({
  PIN_LENGTH: 4,
  pinStore: {
    verifyPin: jest.fn(),
    getFails: jest.fn(async () => ({ count: 0, until: 0 })),
    addFail: jest.fn(),
    clearFails: jest.fn(async () => {}),
  },
}));

const store = jest.mocked(pinStore);

async function mount(onUnlock = jest.fn()) {
  await render(<LockScreen onUnlock={onUnlock} biometricAvailable={false} />);
  return onUnlock;
}

describe('LockScreen', () => {
  beforeEach(() => jest.clearAllMocks());

  it('no pierde toques aunque lleguen todos antes de volver a pintar', async () => {
    store.verifyPin.mockResolvedValue(true);
    const onUnlock = await mount();
    const keys = ['1', '2', '3', '4'].map((k) => screen.getByLabelText(k));
    await act(async () => {
      for (const key of keys) void fireEvent.press(key);
    });
    expect(store.verifyPin).toHaveBeenCalledWith('1234');
    expect(onUnlock).toHaveBeenCalled();
    expect(store.clearFails).toHaveBeenCalled();
  });

  it('tras demasiados fallos hace esperar y no acepta más toques', async () => {
    store.verifyPin.mockResolvedValue(false);
    store.addFail.mockResolvedValue({ count: 5, until: Date.now() + 30_000 });
    const onUnlock = await mount();
    for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByLabelText('9'));
    expect(await screen.findByText(/Demasiados intentos/)).toBeTruthy();

    for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByLabelText('9'));
    expect(store.verifyPin).toHaveBeenCalledTimes(1);
    expect(onUnlock).not.toHaveBeenCalled();
  });
});
