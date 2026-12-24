/** 0.4 → "12 días"; 1 → "1 mes"; 2.34 → "2.3 meses". */
export function formatCoverage(months: number): string {
  if (months < 0.95) {
    const days = Math.floor(months * 30);
    return days === 1 ? '1 día' : `${days} días`;
  }
  const rounded = Math.round(months * 10) / 10;
  return rounded === 1 ? '1 mes' : `${rounded} meses`;
}
