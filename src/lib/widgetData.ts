/** Arma los textos del widget «Resumen» del iPhone. Todo llega ya escrito: el
 * widget corre aparte de la app y no tiene sus formatos ni sus preferencias. */
import type { BudgetReport, MonthForecast } from '@/api/types';
import { formatShortDate, todayISO } from '@/lib/date';
import { formatMoney, toNumber } from '@/lib/money';

export type AccentProps = { accentLight: string; accentDark: string };

export type SummaryWidgetProps = AccentProps & {
  workspace: string;
  title: string;
  amount: string;
  detail: string;
  /** De 0 a 1. Sin presupuesto, o con los montos ocultos, no hay barra. */
  progress?: number;
  over: boolean;
  daily?: string;
  updated: string;
  /** En lugar del resumen, cuando no hay `amount`. */
  message?: string;
};

const MASK = '••••';

export function summaryWidgetProps({
  report,
  forecast,
  workspace,
  hideAmounts,
  updatedAt,
  accent,
}: {
  report: BudgetReport;
  forecast?: MonthForecast;
  workspace: string;
  hideAmounts: boolean;
  updatedAt: Date;
  accent: AccentProps;
}): SummaryWidgetProps {
  const money = (value: number) => (hideAmounts ? MASK : formatMoney(value, report.base_currency));
  const budgeted = toNumber(report.totals.budgeted);
  const spent = toNumber(report.totals.spent);
  const left = budgeted - spent;
  const hasBudget = budgeted > 0;
  const until = `hasta el ${formatShortDate(report.period_end)}`;
  const safe = toNumber(forecast?.safe_daily);
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    ...accent,
    workspace,
    title: !hasBudget ? 'Gastaste' : left < 0 ? 'Te pasaste por' : 'Te queda',
    amount: money(hasBudget ? Math.abs(left) : spent),
    detail: hasBudget ? `de ${money(budgeted)} ${until}` : until,
    ...(hasBudget && !hideAmounts ? { progress: Math.min(Math.max(spent / budgeted, 0), 1) } : null),
    over: hasBudget && left < 0,
    ...(safe > 0 ? { daily: money(safe) } : null),
    updated: `Al ${formatShortDate(todayISO(updatedAt))}, ${pad(updatedAt.getHours())}:${pad(updatedAt.getMinutes())}`,
  };
}

/** Medianoche siguiente al cierre del período: desde ahí el resumen ya no vale. */
export function periodExpiry(report: BudgetReport): Date {
  const [y, m, d] = report.period_end.split('-').map(Number);
  return new Date(y, m - 1, d + 1);
}
