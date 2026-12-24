import { formatDuration, planSavings } from '../debtPlan';

it.each([
  [1, '1 mes'],
  [12, '1 año'],
  [26, '2 años y 2 meses'],
])('formatDuration(%i)', (months, text) => {
  expect(formatDuration(months)).toBe(text);
});

it('planSavings compara contra pagar sólo los mínimos', () => {
  const plan = { months: 10, interest: '100.00', order: [] };
  expect(planSavings({ months: 24, interest: '350.50', order: [] }, plan)).toEqual({
    never: false,
    interest: 250.5,
    months: 14,
  });
  expect(planSavings({ months: null, interest: null, order: [] }, plan)?.never).toBe(true);
});
