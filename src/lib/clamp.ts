/** Deja `v` entre `lo` y `hi`. Los gestos la llaman desde el hilo de la interfaz: sin
 * `'worklet'`, en el iPhone eso cierra la app. */
export function clamp(v: number, lo: number, hi: number): number {
  'worklet';
  return Math.min(hi, Math.max(lo, v));
}
