import type { ISODate, ISODateTime } from '@/api/types';

export interface YearMonth {
  year: number;
  month: number; // 1-12
}

export function currentYearMonth(now = new Date()): YearMonth {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function addMonths({ year, month }: YearMonth, delta: number): YearMonth {
  const zeroBased = month - 1 + delta;
  return {
    year: year + Math.floor(zeroBased / 12),
    month: ((zeroBased % 12) + 12) % 12 + 1,
  };
}

export function isSameOrAfter(a: YearMonth, b: YearMonth): boolean {
  return a.year > b.year || (a.year === b.year && a.month >= b.month);
}

const MONTHS_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** "Agosto 2026" */
export function formatYearMonth({ year, month }: YearMonth): string {
  const name = MONTHS_ES[month - 1] ?? '';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

const MONTHS_SHORT_ES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

/** "ago" -- para etiquetas de eje en gráficos donde no entra el nombre completo. */
export function formatMonthShort({ month }: YearMonth): string {
  return MONTHS_SHORT_ES[month - 1] ?? '';
}

/** Primer y último día del mes como ISODate (YYYY-MM-DD). */
export function monthRange({ year, month }: YearMonth): { from: ISODate; to: ISODate } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

export function todayISO(now = new Date()): ISODate {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "31 ago" — fecha corta para listas. */
export function daysAgoISO(days: number, now = new Date()): ISODate {
  return todayISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

export function formatShortDate(iso: ISODate): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS_ES[m - 1]?.slice(0, 3) ?? ''}`;
}

/** "3 de septiembre de 2026" — fecha completa, para encabezados destacados. */
export function formatLongDate(iso: ISODate): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} de ${MONTHS_ES[m - 1] ?? ''} de ${y}`;
}

/** "31 ago, 14:05" — fecha y hora, p. ej. el último uso de un token. Sin año: para
 * fechas que se asumen recientes -- ver `formatLongDateTime` si puede ser de hace
 * meses o quedar lejos en el futuro (p. ej. el vencimiento de una suscripción anual). */
export function formatDateTime(iso: ISODateTime): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${MONTHS_ES[d.getMonth()]?.slice(0, 3) ?? ''}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "22 de septiembre de 2026" — fecha completa con año, a partir de un datetime ISO.
 * `formatDateTime` omite el año a propósito (asume "reciente"); esto es lo contrario,
 * para fechas que pueden quedar lejos: cuándo empezó o vence una suscripción, sobre
 * todo la anual -- sin el año, "22 sep" es ambiguo entre este año y el que viene. */
export function formatLongDateTime(iso: ISODateTime): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate()} de ${MONTHS_ES[d.getMonth()] ?? ''} de ${d.getFullYear()}`;
}

const WEEKDAYS_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "hoy" / "ayer" / "vie 29 ago" — encabezado de día en el historial. */
/**
 * Un movimiento con fecha posterior a hoy es real (no una proyección de
 * `ScheduledItem`) pero igual conviene distinguirlo visualmente del
 * historial -- quien creó a mano una transacción con fecha futura (ej.
 * cargar un gasto ya sabido de antemano) puede confundirla con algo que ya
 * pasó si el encabezado del día se ve igual que cualquier otro (hallazgo de
 * la auditoría de producto, §11: "1 dic" arriba de "ayer" sin separación).
 */
export function isFutureDay(iso: ISODate, now = new Date()): boolean {
  return iso > todayISO(now);
}

export function formatDayHeader(iso: ISODate, now = new Date()): string {
  if (iso === todayISO(now)) return 'hoy';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (iso === todayISO(yesterday)) return 'ayer';

  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const wd = WEEKDAYS_ES[new Date(y, m - 1, d).getDay()] ?? '';
  return `${wd} ${d} ${MONTHS_ES[m - 1]?.slice(0, 3) ?? ''}`;
}

/** «Hoy», «Ayer», «Mañana»… sólo para fechas a ±2 días de hoy; null para el resto. */
export function relativeDayLabel(iso: ISODate, now = new Date()): string | null {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / 86_400_000);
  switch (diff) {
    case -2:
      return 'Anteayer';
    case -1:
      return 'Ayer';
    case 0:
      return 'Hoy';
    case 1:
      return 'Mañana';
    case 2:
      return 'Pasado mañana';
    default:
      return null;
  }
}
