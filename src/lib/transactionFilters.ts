import type { TransactionListParams } from '@/api/resources';
import type { Transaction, TransactionType } from '@/api/types';

/** `refundable` = marcadas, devueltas o no; `pending` = marcadas y sin devolver;
 * `refund` = el ingreso que devuelve la plata. */
export type RefundFilter = 'refundable' | 'pending' | 'refunded' | 'refund';

export type FlagKey =
  | 'has_receipt'
  | 'is_recurring'
  | 'is_installment'
  | 'is_autopay'
  | 'is_split'
  | 'is_shared'
  | 'category_guessed'
  | 'off_budget';

export interface TransactionFilters {
  type: TransactionType | null;
  /** Dentro de un grupo alcanza con cumplir una opción; entre grupos, todas. */
  wallets: string[];
  categories: string[];
  tags: string[];
  /** Parte del monto, como se escribe: "45.9" encuentra 45.90 y 145.99. */
  amountText: string;
  refund: RefundFilter | null;
  /** true = la tiene, false = no la tiene, ausente = da igual. */
  flags: Partial<Record<FlagKey, boolean>>;
}

export const EMPTY_FILTERS: TransactionFilters = {
  type: null,
  wallets: [],
  categories: [],
  tags: [],
  amountText: '',
  refund: null,
  flags: {},
};

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Ingresos',
  expense: 'Gastos',
  transfer: 'Transferencias',
};

export const REFUND_OPTIONS: { value: RefundFilter; label: string }[] = [
  { value: 'refundable', label: 'Reembolsables' },
  { value: 'pending', label: 'No reembolsadas' },
  { value: 'refunded', label: 'Reembolsadas' },
  { value: 'refund', label: 'Reembolsos recibidos' },
];

/** `matches` tiene que decir lo mismo que el filtro homónimo del servidor
 * (`TransactionFilter` en el backend): el mes se filtra acá, el historial allá. */
export const FLAGS: {
  key: FlagKey;
  yes: string;
  no: string;
  matches: (t: Transaction, wanted: boolean) => boolean;
}[] = [
  { key: 'has_receipt', yes: 'Con recibo', no: 'Sin recibo', matches: (t, w) => !!t.has_receipt === w },
  { key: 'is_recurring', yes: 'Recurrentes', no: 'No recurrentes', matches: (t, w) => !!t.is_recurring === w },
  { key: 'is_installment', yes: 'A cuotas', no: 'Sin cuotas', matches: (t, w) => (t.source === 'installment') === w },
  { key: 'is_autopay', yes: 'Cargo automático', no: 'Sin cargo automático', matches: (t, w) => !!t.is_autopay === w },
  { key: 'is_split', yes: 'Divididas por categoría', no: 'Sin dividir por categoría', matches: (t, w) => !!t.split_group === w },
  { key: 'is_shared', yes: 'Divididas con personas', no: 'Sin dividir con personas', matches: (t, w) => (t.shares?.length ?? 0) > 0 === w },
  { key: 'category_guessed', yes: 'Categoría automática', no: 'Categoría elegida', matches: (t, w) => !!t.category_guessed === w },
  {
    key: 'off_budget',
    yes: 'Fuera de presupuesto',
    no: 'En presupuesto',
    matches: (t, w) =>
      w ? t.type === 'expense' && !t.counts_toward_budget : t.type !== 'income' && t.counts_toward_budget,
  },
];

/** "$1,234.5" → "1234.5", "12,50" → "12.50"; null si no parece un monto.
 * Gemela de `normalize_amount_text` del backend. */
export function normalizeAmountText(value: string): string | null {
  let text = value.replace(/[\s$€]/g, '');
  if (!text.includes('.')) text = text.replace(/,(\d{1,2})$/, '.$1');
  return /^(?:\d[\d,]*(?:\.\d*)?|\.\d+)$/.test(text) ? text.replace(/,/g, '') : null;
}

export function amountMatches(amount: string, text: string): boolean {
  const wanted = normalizeAmountText(text);
  return wanted !== null && amount.includes(wanted);
}

export function matchesFilters(t: Transaction, f: TransactionFilters): boolean {
  if (f.type && t.type !== f.type) return false;
  if (
    f.wallets.length > 0 &&
    !f.wallets.includes(t.wallet) &&
    !(t.to_wallet && f.wallets.includes(t.to_wallet))
  ) {
    return false;
  }
  if (f.categories.length > 0 && !(t.category && f.categories.includes(t.category))) return false;
  if (f.tags.length > 0 && !(t.tags ?? []).some((tag) => f.tags.includes(tag.id))) return false;
  if (f.amountText.trim() && !amountMatches(t.amount, f.amountText)) return false;
  if (f.refund === 'refundable' && !t.is_refundable) return false;
  if (f.refund === 'pending' && !(t.is_refundable && !t.is_refunded)) return false;
  if (f.refund === 'refunded' && !t.is_refunded) return false;
  if (f.refund === 'refund' && !t.refund_of) return false;
  return FLAGS.every(({ key, matches }) => {
    const wanted = f.flags[key];
    return wanted === undefined || matches(t, wanted);
  });
}

export function filtersToParams(f: TransactionFilters): TransactionListParams {
  return {
    ...(f.type ? { type: f.type } : {}),
    ...(f.wallets.length > 0 ? { wallets: f.wallets.join(',') } : {}),
    ...(f.categories.length > 0 ? { categories: f.categories.join(',') } : {}),
    ...(f.tags.length > 0 ? { tags: f.tags.join(',') } : {}),
    ...(f.amountText.trim() ? { amount_text: f.amountText.trim() } : {}),
    ...(f.refund ? { refund: f.refund } : {}),
    ...f.flags,
  };
}

export function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/** Da igual → la tiene → no la tiene → da igual. */
export function cycleFlag(flags: TransactionFilters['flags'], key: FlagKey): TransactionFilters['flags'] {
  const { [key]: current, ...rest } = flags;
  if (current === undefined) return { ...rest, [key]: true };
  return current ? { ...rest, [key]: false } : rest;
}

export interface ActiveFilter {
  key: string;
  label: string;
  /** Los filtros sin éste. */
  without: TransactionFilters;
}

type Named = { id: string; name: string };

/** Un elemento por cada filtro puesto, para mostrarlos (y quitarlos) uno por uno. */
export function activeFilters(
  f: TransactionFilters,
  names: { wallets: Named[]; categories: Named[]; tags: Named[] },
): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  if (f.type) out.push({ key: 'type', label: TYPE_LABELS[f.type], without: { ...f, type: null } });
  if (f.amountText.trim()) {
    out.push({ key: 'amount', label: `Monto: ${f.amountText.trim()}`, without: { ...f, amountText: '' } });
  }
  if (f.refund) {
    out.push({
      key: 'refund',
      label: REFUND_OPTIONS.find((o) => o.value === f.refund)!.label,
      without: { ...f, refund: null },
    });
  }
  for (const group of ['wallets', 'categories', 'tags'] as const) {
    for (const id of f[group]) {
      out.push({
        key: `${group}:${id}`,
        label: names[group].find((n) => n.id === id)?.name ?? '—',
        without: { ...f, [group]: toggle(f[group], id) },
      });
    }
  }
  for (const { key, yes, no } of FLAGS) {
    const wanted = f.flags[key];
    if (wanted === undefined) continue;
    const { [key]: _, ...flags } = f.flags;
    out.push({ key, label: wanted ? yes : no, without: { ...f, flags } });
  }
  return out;
}
