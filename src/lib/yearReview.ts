import type { ISODate } from '@/api/types';

/** El año que toca repasar en estas fechas (26 dic – 15 ene), o `null`. */
export function yearToReview(today: ISODate): number | null {
  const year = Number(today.slice(0, 4));
  const day = today.slice(5);
  if (day >= '12-26') return year;
  if (day <= '01-15') return year - 1;
  return null;
}
