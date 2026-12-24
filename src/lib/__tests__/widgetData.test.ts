import type { BudgetReport, MonthForecast } from '@/api/types';
import { periodExpiry, summaryWidgetProps } from '@/lib/widgetData';

const report = (budgeted: string, spent: string) =>
  ({
    period_start: '2026-12-01',
    period_end: '2026-12-31',
    base_currency: 'USD',
    totals: { budgeted, spent, remaining: '0' },
  }) as BudgetReport;

const build = (r: BudgetReport, hideAmounts = false, safe = '12.5') =>
  summaryWidgetProps({
    report: r,
    forecast: { safe_daily: safe } as MonthForecast,
    workspace: 'Casa',
    hideAmounts,
    updatedAt: new Date(2026, 11, 23, 9, 5),
    accent: { accentLight: '#000000', accentDark: '#FFFFFF' },
  });

describe('summaryWidgetProps', () => {
  it('muestra lo que queda', () => {
    const props = build(report('500', '125'));
    expect(props).toMatchObject({ title: 'Te queda', progress: 0.25, over: false, updated: 'Al 23 dic, 09:05' });
    expect(props.amount).toContain('375.00');
    expect(props.daily).toContain('12.50');
  });

  it('avisa si te pasaste, con la barra llena', () => {
    const props = build(report('100', '130'), false, '0');
    expect(props).toMatchObject({ title: 'Te pasaste por', progress: 1, over: true });
    expect(props.amount).toContain('30.00');
    expect(props).not.toHaveProperty('daily');
  });

  it('sin presupuesto muestra el gasto y ninguna barra', () => {
    const props = build(report('0', '80'));
    expect(props).toMatchObject({ title: 'Gastaste', over: false });
    expect(props.amount).toContain('80.00');
    expect(props).not.toHaveProperty('progress');
  });

  it('con los montos ocultos no sale ninguna cifra ni la proporción', () => {
    const props = build(report('500', '125'), true);
    expect(props).not.toHaveProperty('progress');
    expect([props.amount, props.detail, props.daily].join()).not.toMatch(/125|375|500|12\.5/);
  });
});

it('el resumen vence a la medianoche del último día', () => {
  expect(periodExpiry(report('1', '1'))).toEqual(new Date(2027, 0, 1));
});
