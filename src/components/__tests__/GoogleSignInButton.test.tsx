import { render, screen } from '@testing-library/react-native';

import { GoogleSignInButton } from '@/components/GoogleSignInButton';

const mockUseRequest = jest.fn();
jest.mock('expo-auth-session/providers/google', () => ({
  useIdTokenAuthRequest: (...args: unknown[]) => mockUseRequest(...args),
}));
jest.mock('@/store/auth', () => ({ useAuthStore: () => jest.fn() }));
// jest corre como iOS: con sólo el id de la web, el hook real lanza un error.
jest.mock('@/config', () => ({ config: { google: { webClientId: 'web' } } }));

it('sin el id de esta plataforma no se muestra ni prepara el ingreso', async () => {
  await render(<GoogleSignInButton />);
  expect(screen.queryByText('Continuar con Google')).toBeNull();
  expect(mockUseRequest).not.toHaveBeenCalled();
});
