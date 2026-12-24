import { yearToReview } from '../yearReview';

it.each([
  ['2026-12-25', null],
  ['2026-12-26', 2026],
  ['2027-01-15', 2026],
  ['2027-01-16', null],
])('yearToReview(%s)', (day, year) => {
  expect(yearToReview(day)).toBe(year);
});
