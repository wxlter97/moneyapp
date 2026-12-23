/**
 * PIN de bloqueo: se guarda hasheado (SHA-256), nunca en texto plano, en
 * SecureStore (Keychain/Keystore) en nativo o localStorage en web — mismo
 * patrón multiplataforma que `api/tokenStorage`, pero sin duplicarlo ahí
 * porque son cosas distintas (sesión vs. bloqueo de pantalla).
 */
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

export const PIN_LENGTH = 4;

const HASH_KEY = 'budget.security.pin_hash';
const FAILS_KEY = 'budget.security.pin_fails';

/** Intentos fallidos seguidos antes de empezar a hacer esperar. */
export const PIN_FREE_ATTEMPTS = 5;
const MAX_WAIT_MS = 15 * 60_000;

/** Espera tras `count` fallos seguidos: 30 s al quinto y el doble con cada uno más, hasta 15 min. */
export function pinWaitMs(count: number): number {
  if (count < PIN_FREE_ATTEMPTS) return 0;
  return Math.min(30_000 * 2 ** (count - PIN_FREE_ATTEMPTS), MAX_WAIT_MS);
}

interface PinFails {
  count: number;
  /** Hasta cuándo no se aceptan intentos (epoch ms). */
  until: number;
}
const isWeb = Platform.OS === 'web';

async function setItem(key: string, value: string | null): Promise<void> {
  if (isWeb) {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return;
  }
  if (value == null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (isWeb) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function hash(pin: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, pin);
}

export const pinStore = {
  async hasPin(): Promise<boolean> {
    return (await getItem(HASH_KEY)) != null;
  },

  async setPin(pin: string): Promise<void> {
    await setItem(HASH_KEY, await hash(pin));
    await setItem(FAILS_KEY, null);
  },

  /** Fallos seguidos, guardados: cerrar la app no reinicia la cuenta. */
  async getFails(): Promise<PinFails> {
    try {
      const saved = JSON.parse((await getItem(FAILS_KEY)) ?? '') as PinFails;
      return { count: Number(saved.count) || 0, until: Number(saved.until) || 0 };
    } catch {
      return { count: 0, until: 0 };
    }
  },

  async addFail(): Promise<PinFails> {
    const count = (await pinStore.getFails()).count + 1;
    const next = { count, until: Date.now() + pinWaitMs(count) };
    await setItem(FAILS_KEY, JSON.stringify(next));
    return next;
  },

  async clearFails(): Promise<void> {
    await setItem(FAILS_KEY, null);
  },

  async verifyPin(pin: string): Promise<boolean> {
    const stored = await getItem(HASH_KEY);
    if (!stored) return false;
    return stored === (await hash(pin));
  },

  async clearPin(): Promise<void> {
    await setItem(HASH_KEY, null);
    await setItem(FAILS_KEY, null);
  },
};
