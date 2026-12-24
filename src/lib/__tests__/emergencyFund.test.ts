import { formatCoverage } from '../emergencyFund';

it.each([
  [0, '0 días'],
  [0.4, '12 días'],
  [0.97, '1 mes'],
  [2.34, '2.3 meses'],
  [6, '6 meses'],
])('formatCoverage(%d)', (months, text) => {
  expect(formatCoverage(months)).toBe(text);
});
