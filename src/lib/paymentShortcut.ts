/**
 * La acción «Registrar pago» de la app Atajos (iPhone, app instalada). El código nativo está en `native/PaymentShortcut.swift`; acá se
 * decide qué carteras puede usar y con qué token.
 */
import { requireOptionalNativeModule } from 'expo';

import { api } from '@/api/client';
import type { PersonalAccessToken } from '@/api/types';
import { config } from '@/config';

interface NativePaymentShortcut {
  read: () => string | null;
  write: (json: string | null) => boolean;
  pending: () => Promise<number>;
  flush: () => Promise<number>;
  clearPending: () => Promise<void>;
}

/** `id` es el de la cartera. */
export interface ShortcutWallet {
  id: string;
  name: string;
  token: string;
  tokenId: string;
  workspaceId: string;
}

// `null` en la web, en Android y en una app instalada sin la acción.
const native = requireOptionalNativeModule<NativePaymentShortcut>('PaymentShortcut');

export const hasPaymentShortcut = native != null;

export function shortcutWallets(): ShortcutWallet[] {
  try {
    const saved = JSON.parse(native?.read() ?? 'null') as { wallets?: ShortcutWallet[] } | null;
    return saved?.wallets ?? [];
  } catch {
    return [];
  }
}

function save(wallets: ShortcutWallet[]) {
  const json = wallets.length ? JSON.stringify({ url: `${config.apiUrl}/quick-add/`, wallets }) : null;
  if (native && !native.write(json)) throw new Error('No se pudo guardar en el iPhone.');
}

/** `created` es la respuesta de crear el token: la única que trae el valor. */
export function activateShortcutWallet(created: PersonalAccessToken, workspaceId: string) {
  if (!created.token) throw new Error('El servidor no devolvió el token.');
  save([
    ...shortcutWallets().filter((w) => w.id !== created.wallet),
    {
      id: created.wallet,
      name: created.wallet_name,
      token: created.token,
      tokenId: created.id,
      workspaceId,
    },
  ]);
}

export function forgetShortcutToken(tokenId: string) {
  const wallets = shortcutWallets();
  const rest = wallets.filter((w) => w.tokenId !== tokenId);
  if (rest.length !== wallets.length) save(rest);
}

/** Pagos que se hicieron sin señal (o con la cartera desactivada) y siguen en el iPhone. */
export async function pendingShortcutPayments(): Promise<number> {
  return (await native?.pending().catch(() => 0)) ?? 0;
}

/** Los envía. Devuelve cuántos entraron. */
export async function flushShortcutPayments(): Promise<number> {
  return (await native?.flush().catch(() => 0)) ?? 0;
}

export async function clearShortcutPayments() {
  await native?.clearPending();
}

/** Al cerrar sesión, antes de perder el acceso: que esos tokens no sigan valiendo. */
export async function revokeShortcutTokens() {
  await Promise.allSettled(
    shortcutWallets().map((w) =>
      api.delete(`/personal-tokens/${w.tokenId}/`, {
        // Puede ser de otro presupuesto que el activo.
        skipWorkspace: true,
        headers: { 'X-Workspace-ID': w.workspaceId },
        timeout: 5000,
      }),
    ),
  );
}

export function clearPaymentShortcut() {
  native?.write(null);
}
