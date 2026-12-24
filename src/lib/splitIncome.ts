/** Lo que queda libre después de los pagos y lo que se aparta. Negativo si no alcanza. */
export function freeAfter(amount: number, bills: number, parts: number[]): number {
  const cents = (n: number) => Math.round(n * 100);
  return (cents(amount) - cents(bills) - parts.reduce((sum, p) => sum + cents(p), 0)) / 100;
}
