import type { DailyBalance } from '@/api/types';

import { lowPoint, whenLabel } from '../dailyBalance';
import { HOME_SECTIONS, orderSections } from '../homeSections';
import { freeAfter } from '../splitIncome';

describe('orderSections', () => {
  it('sin nada guardado usa el orden original', () => {
    expect(orderSections([])).toEqual(Object.keys(HOME_SECTIONS));
  });

  it('respeta lo guardado, quita lo que ya no existe y ubica lo nuevo', () => {
    const order = orderSections(['glance', 'glance', 'vieja', 'forecast', 'categories', 'streak', 'nudges', 'scheduled']);
    expect(order).toEqual(['glance', 'forecast', 'daily', 'categories', 'streak', 'nudges', 'scheduled']);
  });
});

describe('saldo día a día', () => {
  const day = (date: string, balance: string) => ({ date, balance, events: [] });
  const base = {
    days: [day('2026-04-03', '200'), day('2026-04-10', '40'), day('2026-04-15', '900'), day('2026-04-30', '10')],
  } as unknown as DailyBalance;

  it('busca el punto bajo antes del próximo ingreso', () => {
    expect(lowPoint({ ...base, next_income: { date: '2026-04-15' } } as DailyBalance).date).toBe('2026-04-10');
    expect(lowPoint({ ...base, next_income: null } as DailyBalance).date).toBe('2026-04-30');
  });

  it('dice cuándo es', () => {
    expect(whenLabel('2026-04-03', '2026-04-03')).toBe('hoy');
    expect(whenLabel('2026-04-14', '2026-04-03', '2026-04-15')).toMatch(/, un día antes de que te entre dinero$/);
    expect(whenLabel('2026-04-20', '2026-04-03', '2026-04-15')).not.toContain('antes');
  });
});

it('lo libre no arrastra errores de centavos', () => {
  expect(freeAfter(0.3, 0.1, [0.2])).toBe(0);
  expect(freeAfter(100, 80, [30])).toBe(-10);
});
