import type { BudgetGroup, BudgetRow, ISODate } from '@/api/types';
import type { ProgressState } from '@/components/ui/ProgressBar';
import { toNumber } from '@/lib/money';

/** A partir de qué fracción del presupuesto se avisa "cerca del límite". */
export const BUDGET_WARNING_THRESHOLD = 0.8;

export interface BudgetState {
  state: ProgressState;
  /** 0..1 (o más, si se pasó -- quien lo use decide si lo recorta). */
  ratio: number;
  /** Gastó algo sin tener nada presupuestado: no es pasarse, falta ponerle monto. */
  noBudget: boolean;
  /** Se usó justo todo (una renta pagada): ni margen ni problema. */
  complete: boolean;
}

/**
 * Estado de un renglón de presupuesto (categoría, grupo, total del período…). Única
 * fuente de esta lógica: la usan `BudgetProgressRow` y `BudgetMeter`.
 */
export function budgetState(spent: number, budgeted: number): BudgetState {
  const noBudget = budgeted <= 0 && spent > 0;
  const ratio = budgeted > 0 ? spent / budgeted : noBudget ? 1 : 0;
  // En centavos: sumar decimales puede dejar un resto que no es plata.
  const left = Math.round((budgeted - spent) * 100);
  const complete = budgeted > 0 && left === 0;
  const over = budgeted > 0 && left < 0;
  const warning = budgeted > 0 && !over && !complete && ratio >= BUDGET_WARNING_THRESHOLD;
  return { state: over ? 'over' : warning ? 'warning' : 'ok', ratio, noBudget, complete };
}

/** Lo que se puede gastar en un renglón: su monto más lo que acumuló. */
export function budgetLimit(row: { budgeted: string; provision?: string }): number {
  return toNumber(row.budgeted) + toNumber(row.provision);
}

/**
 * Tono de un "disponible" (presupuesto - gastado): rojo si se pasó, verde si
 * queda margen, neutro justo en cero. Se pasa SIEMPRE como `tone` explícito a
 * `Money` -- no se confía en `signed`, que colorea por el signo del número
 * que muestra: un "disponible" ya pasado tiene que verse rojo sin depender de
 * eso (reportado: el negativo de un grupo pasado salía verde).
 */
export function remainingTone(remaining: number): 'income' | 'expense' | 'default' {
  if (remaining < 0) return 'expense';
  if (remaining > 0) return 'income';
  return 'default';
}

const DAY = 86_400_000;

export interface PeriodPace {
  /** Día del período, contando hoy. */
  day: number;
  days: number;
  /** 0..1: cuánto del período ya pasó. */
  ratio: number;
}

/** Por dónde va el período; `null` si no es el actual o dura un solo día. */
export function periodPace(from: ISODate, to: ISODate, today: ISODate): PeriodPace | null {
  if (today < from || today > to || from === to) return null;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  const day = Math.round((Date.parse(today) - Date.parse(from)) / DAY) + 1;
  return { day, days, ratio: day / days };
}

/** Primero lo excedido (de más a menos), después lo que está más cerca del límite, y al
 * final lo que no tiene presupuesto. */
export function sortByUrgency(rows: BudgetRow[]): BudgetRow[] {
  const rank = (r: BudgetRow) => {
    const limit = budgetLimit(r);
    const spent = toNumber(r.spent);
    const { state, ratio, noBudget } = budgetState(spent, limit);
    return state === 'over' ? [0, limit - spent] : noBudget ? [2, -spent] : [1, -ratio];
  };
  return [...rows].sort((a, b) => {
    const [groupA = 0, valueA = 0] = rank(a);
    const [groupB = 0, valueB = 0] = rank(b);
    return groupA - groupB || valueA - valueB;
  });
}

/** Los grupos con algo excedido van primero; el resto conserva su orden. */
export function sortGroups(groups: BudgetGroup[]): BudgetGroup[] {
  const excess = (g: BudgetGroup) =>
    g.rows.reduce((sum, r) => {
      const limit = budgetLimit(r);
      return limit > 0 ? sum + Math.max(0, toNumber(r.spent) - limit) : sum;
    }, 0);
  return [...groups].sort((a, b) => excess(b) - excess(a));
}

export interface CoverSource {
  row: BudgetRow;
  /** Lo que se le puede sacar sin que ella se pase. */
  available: number;
}

/** De qué categorías se puede sacar presupuesto para cubrir `target`, de más a menos. */
export function coverSources(rows: BudgetRow[], target: string): CoverSource[] {
  return rows
    .filter((r) => !r.is_savings && r.category !== target)
    .map((row) => ({
      row,
      available: Math.min(toNumber(row.budgeted), budgetLimit(row) - toNumber(row.spent)),
    }))
    .filter((s) => s.available >= 0.01)
    .sort((a, b) => b.available - a.available);
}
