import { fireEvent, render, screen } from '@testing-library/react-native';

import { SignOutButton } from '@/components/SignOutButton';

const mockSignOut = jest.fn();

jest.mock('@/store/auth', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) => selector({ signOut: mockSignOut }),
}));

describe('SignOutButton', () => {
  beforeEach(() => mockSignOut.mockClear());

  it('pide confirmación antes de cerrar sesión', async () => {
    await render(<SignOutButton />);
    await fireEvent.press(screen.getByText('Cerrar sesión'));
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByText('¿Cerrar sesión en este dispositivo?')).toBeTruthy();

    await fireEvent.press(screen.getByText('Cancelar'));
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('cierra sesión al confirmar', async () => {
    await render(<SignOutButton />);
    await fireEvent.press(screen.getByText('Cerrar sesión'));
    await fireEvent.press(screen.getByText('Cerrar sesión'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});
