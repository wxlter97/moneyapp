/**
 * Estado de sesión: usuario autenticado + fase de arranque.
 *
 * Los tokens NO viven aquí (los maneja `api/client` + `api/tokenStorage`).
 * Aquí sólo el `User` y si ya sabemos o no si hay sesión.
 */
import { isAxiosError } from 'axios';
import { create } from 'zustand';

import * as authApi from '@/api/auth';
import { loadTokens, registerAuthFailureHandler } from '@/api/client';
import { pushDevices } from '@/api/resources';
import type { User } from '@/api/types';
import { clearPaymentShortcut, flushShortcutPayments, revokeShortcutTokens } from '@/lib/paymentShortcut';
import { getCachedPushDevice, clearCachedPushDevice } from '@/lib/notifications';
import { queryClient } from '@/lib/queryClient';
import { unsubscribeWebPush } from '@/lib/webPush';
import { clearWidgets } from '@/widgets/clearWidgets';
import { asyncKVStorage } from './kvStorage';
import { getPendingReferral, useReferralStore } from './referral';
import { useWorkspaceStore } from './workspace';

/** Copia del usuario para poder abrir la app sin internet. */
const USER_KEY = 'budget.user';

async function loadCachedUser(): Promise<User | null> {
  try {
    return JSON.parse((await asyncKVStorage.getItem(USER_KEY)) ?? 'null') as User | null;
  } catch {
    return null;
  }
}

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  user: User | null;
  status: AuthStatus;
  /** Si no es null, `signIn` ya validó usuario/contraseña pero falta el
   * código de 2FA (`verifyTwoFactor`) para terminar de entrar -- todavía
   * NO hay tokens guardados. La pantalla de login lo usa para mostrar el
   * segundo paso en vez del formulario. */
  pendingMfaToken: string | null;

  /** Rehidrata sesión al arrancar la app. Idempotente. */
  bootstrap: () => Promise<void>;
  signIn: (creds: authApi.LoginCredentials) => Promise<void>;
  /** Segundo paso cuando `signIn` dejó `pendingMfaToken` fijado. */
  verifyTwoFactor: (code: string) => Promise<void>;
  /** Vuelve al formulario de usuario/contraseña sin haber completado el 2FA. */
  cancelTwoFactor: () => void;
  signUp: (input: authApi.RegisterInput) => Promise<void>;
  /** "Continuar con Google". Devuelve `created` para saludar distinto la primera vez. */
  signInWithGoogle: (idToken: string) => Promise<{ created: boolean }>;
  /** Vincula Google a la cuenta ya autenticada (Herramientas → Cuenta). */
  linkGoogleAccount: (idToken: string) => Promise<void>;
  /** Termina o saltea el tour de bienvenida (`(app)/onboarding.tsx`) -- lo
   * marca en el backend para que no dependa del dispositivo. */
  markOnboardingCompleted: () => Promise<void>;
  /** Nombre visible: es el que ven los demás miembros de un presupuesto compartido. */
  updateName: (firstName: string, lastName: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: 'loading',
  pendingMfaToken: null,

  bootstrap: async () => {
    let tokens = null;
    try {
      tokens = await loadTokens();
    } catch {
      // Keychain/Keystore no disponible por un momento: sin esto la promesa
      // rechazaba y el arranque se quedaba en "loading" para siempre.
    }
    if (!tokens) {
      set({ status: 'anonymous', user: null });
      return;
    }
    // Con sesión guardada se entra de una y se confirma por detrás: esperar al
    // servidor mandaba al login a quien abría la app sin señal.
    const cached = await loadCachedUser();
    if (cached) set({ status: 'authenticated', user: cached });
    try {
      const user = await authApi.me();
      // Pudo cerrar sesión mientras tanto.
      if (cached && useAuthStore.getState().status !== 'authenticated') return;
      set({ status: 'authenticated', user });
    } catch (err) {
      // Sin `err.response` = la request nunca llegó a resolverse contra el
      // server (sin red todavía, DNS/Wi-Fi reconectando justo al reabrir la
      // PWA desde cero, timeout) -- NO significa que el token sea inválido.
      // Tratarlo igual que un 401 real desloguea con la sesión todavía viva
      // (hallazgo real: "pide login de nuevo al volver a abrir la app" pese
      // a que el refresh dura 60 días -- el bug estaba acá, no en la
      // duración del token). Un 401/403 de verdad ya pasó antes por el
      // interceptor de `api/client.ts`, que intentó refrescar y sólo deja
      // pasar el error si el refresh también falló -- ahí sí es sesión
      // muerta. Un solo reintento corto alcanza para el caso común de "la
      // red todavía no está lista".
      // Lo mismo vale para un 5xx (el servidor despertando de un arranque en
      // frío): tampoco dice nada del token. Se reintenta con espera creciente.
      const transient = (e: unknown) =>
        isAxiosError(e) && (!e.response || e.response.status >= 500);
      if (transient(err)) {
        if (cached) return;
        for (const wait of [1500, 4000]) {
          try {
            await new Promise((resolve) => setTimeout(resolve, wait));
            const user = await authApi.me();
            set({ status: 'authenticated', user });
            return;
          } catch (retryErr) {
            if (!transient(retryErr)) break;
          }
        }
      }
      set({ status: 'anonymous', user: null });
    }
  },

  signIn: async (creds) => {
    const result = await authApi.login(creds);
    if (result.twoFactorRequired) {
      set({ pendingMfaToken: result.mfaToken });
      return;
    }
    set({ status: 'authenticated', user: result.user, pendingMfaToken: null });
  },

  verifyTwoFactor: async (code) => {
    const mfaToken = useAuthStore.getState().pendingMfaToken;
    if (!mfaToken) throw new Error('No hay un login de 2FA pendiente.');
    const user = await authApi.twoFactor.verify(mfaToken, code);
    set({ status: 'authenticated', user, pendingMfaToken: null });
  },

  cancelTwoFactor: () => set({ pendingMfaToken: null }),

  signUp: async (input) => {
    const ref = getPendingReferral() ?? undefined;
    const user = await authApi.register(ref ? { ...input, ref } : input);
    useReferralStore.getState().clear();
    set({ status: 'authenticated', user });
  },

  signInWithGoogle: async (idToken) => {
    const { user, created } = await authApi.loginWithGoogle(idToken, getPendingReferral() ?? undefined);
    // Una cuenta que ya existía no se atribuye: el código se guarda por si
    // en este dispositivo se crea otra.
    if (created) useReferralStore.getState().clear();
    set({ status: 'authenticated', user });
    return { created };
  },

  linkGoogleAccount: async (idToken) => {
    const user = await authApi.linkGoogleAccount(idToken);
    set({ user });
  },

  markOnboardingCompleted: async () => {
    const user = await authApi.updateMe({ onboarding_completed: true });
    set({ user });
  },

  updateName: async (firstName, lastName) => {
    const user = await authApi.updateMe({ first_name: firstName, last_name: lastName });
    set({ user });
  },

  signOut: async () => {
    // Antes de limpiar los tokens: el endpoint de baja pide el mismo auth
    // que el resto del API. Best-effort -- si falla, el token simplemente
    // sigue registrado contra un usuario que ya cerró sesión en este
    // dispositivo (inofensivo: sólo implica un push de más algún día).
    const device = getCachedPushDevice();
    if (device) {
      await pushDevices.unregister(device.token).catch(() => {});
      if (device.platform === 'web') await unsubscribeWebPush().catch(() => {});
      clearCachedPushDevice();
    }
    // Lo que quedó sin enviar necesita esos tokens; sin señal no se espera de más.
    await Promise.race([flushShortcutPayments(), new Promise((done) => setTimeout(done, 5000))]);
    await revokeShortcutTokens();
    await authApi.logout();
    useWorkspaceStore.getState().reset();
    // Que no queden los datos de esta cuenta guardados en el dispositivo.
    queryClient.clear();
    set({ status: 'anonymous', user: null, pendingMfaToken: null });
  },
}));

// Si el refresh falla en cualquier request, caemos a anónimo.
registerAuthFailureHandler(() => {
  useWorkspaceStore.getState().reset();
  queryClient.clear();
  useAuthStore.setState({ status: 'anonymous', user: null, pendingMfaToken: null });
});

useAuthStore.subscribe((s, prev) => {
  if (s.status === 'anonymous') {
    void asyncKVStorage.removeItem(USER_KEY).catch(() => {});
    if (prev.status !== 'anonymous') {
      clearWidgets();
      clearPaymentShortcut();
    }
  } else if (s.user && s.user !== prev.user) {
    void asyncKVStorage.setItem(USER_KEY, JSON.stringify(s.user)).catch(() => {});
  }
});
