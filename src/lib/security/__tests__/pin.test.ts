import * as SecureStore from 'expo-secure-store';

import { pinStore, pinWaitMs } from '../pin';

const saved = new Map<string, string>();

beforeEach(() => {
  saved.clear();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (k) => saved.get(k) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (k, v) => void saved.set(k, v));
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (k) => void saved.delete(k));
});

describe('límite de intentos del PIN', () => {
  it('los primeros cuatro fallos no hacen esperar; después la espera se duplica hasta 15 min', () => {
    expect([1, 4].map(pinWaitMs)).toEqual([0, 0]);
    expect([5, 6, 7].map(pinWaitMs)).toEqual([30_000, 60_000, 120_000]);
    expect(pinWaitMs(50)).toBe(15 * 60_000);
  });

  it('la cuenta queda guardada y se reinicia al acertar', async () => {
    for (let i = 0; i < 5; i++) await pinStore.addFail();
    const fails = await pinStore.getFails();
    expect(fails.count).toBe(5);
    expect(fails.until).toBeGreaterThan(Date.now() + 25_000);

    await pinStore.clearFails();
    expect(await pinStore.getFails()).toEqual({ count: 0, until: 0 });
  });
});
