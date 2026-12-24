import type { DailyBalance } from '@/api/types';
import { formatShortDate } from '@/lib/date';
import { toNumber } from '@/lib/money';

const DAY = 86_400_000;

function days(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

/** El punto más bajo que importa: antes del próximo ingreso, si se sabe cuándo llega. */
export function lowPoint(data: DailyBalance) {
  const income = data.next_income?.date;
  const before = income ? data.days.filter((d) => d.date < income) : [];
  const pool = before.length > 0 ? before : data.days;
  return pool.reduce((low, d) => (toNumber(d.balance) < toNumber(low.balance) ? d : low));
}

/** «el 28 dic, 2 días antes de que te entre dinero». */
export function whenLabel(date: string, today: string, nextIncome?: string | null): string {
  const label = date === today ? 'hoy' : `el ${formatShortDate(date)}`;
  const gap = nextIncome ? days(date, nextIncome) : 0;
  if (gap <= 0) return label;
  return `${label}, ${gap === 1 ? 'un día' : `${gap} días`} antes de que te entre dinero`;
}
