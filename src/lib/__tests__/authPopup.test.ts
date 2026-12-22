import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { completeAuthPopup } from '@/lib/authPopup';

jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));

const complete = WebBrowser.maybeCompleteAuthSession as jest.Mock;

describe('completeAuthPopup', () => {
  const globals = global as Record<string, unknown>;
  const original = { window: globals.window, os: Platform.OS };

  function visit(hash: string) {
    globals.window = { location: { hash } };
  }

  beforeEach(() => {
    complete.mockReset();
    Platform.OS = 'web';
  });

  afterAll(() => {
    Platform.OS = original.os;
    globals.window = original.window;
  });

  it.each(['#state=abc&id_token=xyz', '#error=access_denied&state=abc'])(
    'entrega la respuesta de Google (%s)',
    (hash) => {
      visit(hash);
      completeAuthPopup();
      expect(complete).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['', '#seccion'])('no hace nada en una visita normal (%p)', (hash) => {
    visit(hash);
    completeAuthPopup();
    expect(complete).not.toHaveBeenCalled();
  });

  it('un fallo no impide que arranque la app', () => {
    visit('#id_token=xyz');
    complete.mockImplementation(() => {
      throw new Error('opener de otro origen');
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => completeAuthPopup()).not.toThrow();
    warn.mockRestore();
  });
});
