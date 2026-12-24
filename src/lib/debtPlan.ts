import type { Payoff } from '@/api/types';
import { toNumber } from '@/lib/money';

/** 26 → "2 años y 2 meses". */
export function formatDuration(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years > 0 ? `${years} ${years === 1 ? 'año' : 'años'}` : null,
    rest > 0 ? `${rest} ${rest === 1 ? 'mes' : 'meses'}` : null,
  ].filter(Boolean);
  return parts.join(' y ') || '0 meses';
}

/** Lo que se ahorra un plan contra pagar sólo los mínimos; `never` si así no se termina. */
export function planSavings(minimumsOnly: Payoff | null, plan: Payoff) {
  if (!minimumsOnly || plan.months == null) return null;
  if (minimumsOnly.months == null) return { never: true, interest: 0, months: 0 };
  return {
    never: false,
    interest: Math.max(0, toNumber(minimumsOnly.interest) - toNumber(plan.interest)),
    months: Math.max(0, minimumsOnly.months - plan.months),
  };
}
