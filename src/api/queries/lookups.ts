import { useMemo } from 'react';

import type { Category, Wallet } from '@/api/types';
import type { SelectOption } from '@/components/ui/Select';
import { formatMoney, toNumber } from '@/lib/money';
import { useCategories, useWallets } from './index';

/** Mapa id -> Category, para resolver nombres en listas de transacciones. */
export function useCategoryMap() {
  const q = useCategories();
  const map = useMemo(() => {
    const m = new Map<string, Category>();
    for (const c of q.data ?? []) m.set(c.id, c);
    return m;
  }, [q.data]);
  return { map, query: q };
}

export function useWalletMap() {
  const q = useWallets();
  const map = useMemo(() => {
    const m = new Map<string, Wallet>();
    for (const w of q.data ?? []) m.set(w.id, w);
    return m;
  }, [q.data]);
  return { map, query: q };
}

/** "Visa ···· 4242" o el nombre a secas. */
export function walletLabel(wallet: Wallet | undefined): string {
  if (!wallet) return '—';
  if (wallet.card_last4) return `${wallet.name} ···· ${wallet.card_last4}`;
  return wallet.name;
}

/** «···· 2222 (Adicional)»: un plástico de la cartera, con su etiqueta si tiene. */
export function cardLabel(wallet: Wallet | undefined, last4: string): string {
  const label = wallet?.extra_cards?.find((c) => c.last4 === last4)?.label;
  return `···· ${last4}${label ? ` (${label})` : ''}`;
}

/** Una cartera como opción de un selector, con su saldo a la vista. `hidden`
 * respeta el «ojito» de ocultar montos. */
export function walletOption(wallet: Wallet, hidden = false): SelectOption {
  const balance = toNumber(wallet.current_balance);
  const owes = balance < 0 && (wallet.kind === 'credit' || wallet.purpose === 'debt');
  const amount = formatMoney(owes ? -balance : balance, wallet.currency);
  return {
    value: wallet.id,
    label: walletLabel(wallet),
    detail: hidden ? '••••••' : owes ? `Debés ${amount}` : amount,
    detailTone: !hidden && balance < 0 ? 'expense' : 'default',
  };
}

/**
 * Carteras que se le pueden cargar movimientos: excluye las que agrupan a
 * otras (tienen hijas) -- esas son puramente un contenedor, su saldo
 * mostrado es la suma de sus hijas, el backend rechaza cualquier
 * transacción/recurrente/compra a plazo cargada directo ahí (ver
 * `_reject_if_group_wallet`). Para elegir SIEMPRE la lista completa
 * (p. ej. al asignar `parent` en el formulario de cartera), usá
 * `useWallets()` directo.
 */
export function useAssignableWallets() {
  const q = useWallets();
  const wallets = useMemo(() => {
    const all = q.data ?? [];
    const groupIds = new Set(all.filter((w) => w.parent).map((w) => w.parent as string));
    return all.filter((w) => !groupIds.has(w.id));
  }, [q.data]);
  return { data: wallets, query: q };
}
