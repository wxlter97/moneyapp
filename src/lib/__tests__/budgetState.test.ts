import type { BudgetRow } from '@/api/types';
import { budgetState, coverSources, periodPace, remainingTone, sortByUrgency } from '../budgetState';

const row = (category: string, budgeted: string, spent: string, provision = '0'): BudgetRow => ({
  category,
  category_name: category,
  budgeted,
  spent,
  provision,
  remaining: '0',
  is_savings: false,
});

describe('budgetState', () => {
  it.each([
    [5, 10, { state: 'ok', ratio: 0.5, noBudget: false, complete: false }],
    [85, 100, { state: 'warning', ratio: 0.85, noBudget: false, complete: false }],
    // Una renta pagada entera no es un problema.
    [6, 6, { state: 'ok', ratio: 1, noBudget: false, complete: true }],
    [9, 6, { state: 'over', ratio: 1.5, noBudget: false, complete: false }],
    // Sin presupuesto no es pasarse: falta ponerle un monto.
    [120.38, 0, { state: 'ok', ratio: 1, noBudget: true, complete: false }],
    [0, 0, { state: 'ok', ratio: 0, noBudget: false, complete: false }],
  ])('%s de %s', (spent, budgeted, expected) => {
    expect(budgetState(spent, budgeted)).toEqual(expected);
  });

  it('un resto de decimales no cuenta como pasarse', () => {
    expect(budgetState(0.1 + 0.2, 0.3).complete).toBe(true);
  });
});

it('periodPace: día, total y fracción; null fuera del período', () => {
  expect(periodPace('2026-12-01', '2026-12-31', '2026-12-24')).toEqual({ day: 24, days: 31, ratio: 24 / 31 });
  expect(periodPace('2026-11-01', '2026-11-30', '2026-12-24')).toBeNull();
  expect(periodPace('2026-12-24', '2026-12-24', '2026-12-24')).toBeNull();
});

it('sortByUrgency: excedidas, cerca del límite y al final las que no tienen monto', () => {
  const rows = [row('sin', '0', '50'), row('bien', '100', '10'), row('pasada', '100', '110'),
    row('justa', '100', '90'), row('muy pasada', '100', '180'), row('acumulada', '100', '110', '100')];
  expect(sortByUrgency(rows).map((r) => r.category)).toEqual([
    'muy pasada', 'pasada', 'justa', 'acumulada', 'bien', 'sin',
  ]);
});

it('coverSources: sólo lo que queda del presupuesto del período, de más a menos', () => {
  const rows = [row('super', '175', '12.30'), row('comida', '225', '305.92'), row('ocio', '20', '5', '50'),
    row('luz', '40', '40')];
  expect(coverSources(rows, 'comida').map((s) => [s.row.category, Number(s.available.toFixed(2))])).toEqual([
    ['super', 162.7],
    ['ocio', 20],
  ]);
});

describe('remainingTone', () => {
  it('pasado = rojo, con margen = verde, en cero = neutro', () => {
    expect(remainingTone(-20)).toBe('expense');
    expect(remainingTone(30)).toBe('income');
    expect(remainingTone(0)).toBe('default');
  });
});
