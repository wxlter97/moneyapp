import type { ISODate, SavingsPlan } from '@/api/types';
import { formatYearMonth } from '@/lib/date';

/**
 * Cuánto apartar cada mes para juntar `missing` antes de `date`, contando el mes
 * actual y el de la fecha. Misma cuenta que `goal_plan` en el backend; acá sirve
 * para mostrarla mientras se edita la meta. `null` si la fecha ya pasó.
 */
export function monthlyToReach(missing: number, date: ISODate, today: ISODate): number | null {
  if (!date || date < today) return null;
  const [y, m] = date.split('-').map(Number);
  const [ty, tm] = today.split('-').map(Number);
  const months = (y - ty) * 12 + (m - tm) + 1;
  return Math.ceil(Math.round((Math.max(0, missing) / months) * 1e6) / 1e4) / 100;
}

/** "2027-06-30" → "junio 2027". */
export function goalMonth(date: ISODate): string {
  const [year, month] = date.split('-').map(Number);
  return formatYearMonth({ year, month }).toLowerCase();
}

/** Las metas que piden algo este mes: apartar, o corregir su fecha. */
export function plansToShow(plans: SavingsPlan[] | undefined): SavingsPlan[] {
  return (plans ?? []).filter((p) => p.status !== 'reached');
}
