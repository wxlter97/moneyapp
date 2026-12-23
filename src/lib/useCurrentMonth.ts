import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { currentYearMonth, type YearMonth } from './date';

const same = (a: YearMonth, b: YearMonth) => a.year === b.year && a.month === b.month;

/**
 * Mes elegido en pantalla, que arranca en el actual. En el teléfono la app
 * puede quedar abierta días: si se vuelve a ella en otro mes y se estaba
 * viendo "el actual", pasa al nuevo (si se eligió otro a mano, no lo toca).
 */
export function useCurrentMonth() {
  const [month, setMonth] = useState(currentYearMonth);
  const today = useRef(month);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      const before = today.current;
      const now = currentYearMonth();
      if (same(before, now)) return;
      today.current = now;
      setMonth((shown) => (same(shown, before) ? now : shown));
    });
    return () => sub.remove();
  }, []);
  return [month, setMonth] as const;
}
