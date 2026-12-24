/**
 * Movimientos anotados sin conexión, a la espera de enviarse. Quedan en el
 * dispositivo hasta que el servidor los confirma, también si se cierra la sesión:
 * los envía la misma persona cuando vuelve a entrar.
 */
import { isAxiosError } from 'axios';
import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { api } from '@/api/client';
import { errorMessage } from '@/api/errors';
import type { TransactionInput } from '@/api/types';
import { asyncKVStorage } from './kvStorage';

export interface OutboxItem {
  /** El servidor lo usa como id del movimiento: enviarlo dos veces no lo repite. */
  id: string;
  userId: number;
  workspaceId: string;
  input: TransactionInput;
  /** Por qué el servidor no lo aceptó. No se reintenta solo. */
  error?: string;
}

interface OutboxState {
  items: OutboxItem[];
  add: (item: OutboxItem) => void;
  remove: (id: string) => void;
}

export const useOutboxStore = create<OutboxState>()(
  persist(
    (set) => ({
      items: [],
      add: (item) => set((s) => ({ items: [...s.items.filter((i) => i.id !== item.id), item] })),
      remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
    }),
    {
      name: 'budget.outbox',
      storage: createJSONStorage(() => asyncKVStorage),
      partialize: (s) => ({ items: s.items }),
    },
  ),
);

export const newClientId = randomUUID;

/** Sin respuesta, no se sabe si llegó: es seguro guardarlo y enviarlo de nuevo. */
export function isOffline(err: unknown): boolean {
  return isAxiosError(err) && !err.response;
}

function isTemporary(err: unknown): boolean {
  if (!isAxiosError(err)) return false;
  const status = err.response?.status;
  return !status || status >= 500 || status === 401 || status === 408 || status === 429;
}

let sending: Promise<number> | null = null;

/** Envía lo pendiente de `userId`. Devuelve cuántos entraron. */
export function sendOutbox(userId: number, retryRejected = false): Promise<number> {
  sending ??= send(userId, retryRejected).finally(() => {
    sending = null;
  });
  return sending;
}

async function send(userId: number, retryRejected: boolean): Promise<number> {
  // En la web, otra pestaña pudo agregar o enviar.
  await useOutboxStore.persist.rehydrate();
  let sent = 0;
  for (const item of useOutboxStore.getState().items) {
    if (item.userId !== userId || (item.error && !retryRejected)) continue;
    try {
      await api.post(
        '/transactions/',
        { ...item.input, client_id: item.id },
        // Puede ser de otro presupuesto que el activo.
        { skipWorkspace: true, headers: { 'X-Workspace-ID': item.workspaceId } },
      );
      useOutboxStore.getState().remove(item.id);
      sent += 1;
    } catch (err) {
      if (isTemporary(err)) break;
      useOutboxStore.setState((s) => ({
        items: s.items.map((i) =>
          i.id === item.id ? { ...i, error: errorMessage(err, 'El servidor no lo aceptó.') } : i,
        ),
      }));
    }
  }
  return sent;
}
