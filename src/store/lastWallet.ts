/**
 * Última cartera con la que se registró un movimiento, por presupuesto: es la
 * que se propone al agregar otro cuando ninguna está marcada por defecto.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { Wallet } from '@/api/types';
import { asyncKVStorage } from './kvStorage';

interface LastWalletState {
  byWorkspace: Record<string, string>;
  hydrated: boolean;
  remember: (workspaceId: string, walletId: string) => void;
}

export const useLastWalletStore = create<LastWalletState>()(
  persist(
    (set) => ({
      byWorkspace: {},
      hydrated: false,
      remember: (workspaceId, walletId) =>
        set((s) => ({ byWorkspace: { ...s.byWorkspace, [workspaceId]: walletId } })),
    }),
    {
      name: 'budget.lastWallet',
      storage: createJSONStorage(() => asyncKVStorage),
      partialize: (s) => ({ byWorkspace: s.byWorkspace }),
      onRehydrateStorage: () => () => {
        useLastWalletStore.setState({ hydrated: true });
      },
    },
  ),
);

/** La marcada por defecto; si no hay, la última usada; si no, la primera de gasto. */
export function pickDefaultWallet(
  wallets: Pick<Wallet, 'id' | 'is_default' | 'purpose'>[],
  lastUsedId?: string,
): string | null {
  const pick =
    wallets.find((w) => w.is_default) ??
    wallets.find((w) => w.id === lastUsedId) ??
    wallets.find((w) => w.purpose === 'spending') ??
    wallets[0];
  return pick?.id ?? null;
}
