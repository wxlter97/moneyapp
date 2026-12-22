import { Platform } from 'react-native';

import { pushDevices } from '@/api/resources';
import { explainPushFailure } from '@/lib/notifications';

jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn() }));
jest.mock('@/api/resources', () => ({ pushDevices: { vapidPublicKey: jest.fn() } }));
jest.mock('@/store/pushPref', () => ({
  usePushPrefStore: { getState: () => ({ enabled: true }) },
}));
jest.mock('@/lib/webPush', () => ({ getWebPushSubscription: jest.fn(async () => null) }));

const vapidPublicKey = pushDevices.vapidPublicKey as jest.Mock;

describe('explainPushFailure (web)', () => {
  const globals = global as Record<string, unknown>;
  const original = { window: globals.window, Notification: globals.Notification, os: Platform.OS };

  function stubBrowser(permission: string) {
    const Notification = { permission };
    globals.Notification = Notification;
    globals.window = { Notification, PushManager: {} };
  }

  beforeEach(() => {
    Platform.OS = 'web';
    vapidPublicKey.mockResolvedValue('clave');
  });

  afterEach(() => {
    Platform.OS = original.os;
    globals.window = original.window;
    globals.Notification = original.Notification;
  });

  it('distingue un navegador sin soporte', async () => {
    globals.window = {};
    expect(await explainPushFailure()).toMatch(/no admite avisos/);
  });

  it('avisa si el servidor no tiene la clave, aunque falte el permiso', async () => {
    stubBrowser('default');
    vapidPublicKey.mockResolvedValue('');
    expect(await explainPushFailure()).toMatch(/servidor no tiene configurados/);
  });

  it('avisa si no se pudo hablar con el servidor', async () => {
    stubBrowser('granted');
    vapidPublicKey.mockRejectedValue(new Error('red'));
    expect(await explainPushFailure()).toMatch(/contactar al servidor/);
  });

  it.each([
    ['denied', /bloqueado/],
    ['default', /falta el permiso/],
    ['granted', /El permiso está concedido/],
  ])('con permiso %s explica la causa', async (permission, expected) => {
    stubBrowser(permission);
    expect(await explainPushFailure()).toMatch(expected);
  });
});
