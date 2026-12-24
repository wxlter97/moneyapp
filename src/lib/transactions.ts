import { useRef, useState } from 'react';

import { useDeleteTransaction } from '@/api/queries';
import type { ISODate, Transaction } from '@/api/types';
import { useSnackbarStore } from '@/store/snackbar';
import { haptics } from './haptics';
import { toNumber } from './money';

export interface TypeTotals {
  income: number;
  expenses: number;
  net: number;
  /** Lo apartado menos lo retirado. */
  savings: number;
}

/** Lo que un movimiento suma (o resta) a lo ahorrado; 0 si no es ahorro. */
export function savingsAmount(t: Transaction): number {
  if (t.savings_flow === 'in') return toNumber(t.amount);
  return t.savings_flow === 'out' ? -toNumber(t.amount) : 0;
}

/** Lo que suma como gasto: las transferencias con categoría también, y sin lo reembolsado.
 * Misma regla que `EXPENSE_Q` y `NET_AMOUNT` en el servidor. */
export function expenseAmount(t: Transaction): number {
  const isExpense = t.type === 'expense' || (t.type === 'transfer' && !!t.category);
  return isExpense && !t.savings_flow ? toNumber(t.amount) - toNumber(t.refunded_amount) : 0;
}

/** Un reembolso no es un ingreso: ya bajó el gasto que devuelve. */
export function incomeAmount(t: Transaction): number {
  return t.type === 'income' && !t.refund_of ? toNumber(t.amount) : 0;
}

/**
 * Suma ingresos y gastos de una lista de transacciones usando `txn.type`.
 * Una transferencia sin categoría no cuenta, y lo que se ahorra va aparte, en `savings`.
 */
export function summarizeByType(transactions: Transaction[]): TypeTotals {
  let income = 0;
  let expenses = 0;
  let savings = 0;
  for (const t of transactions) {
    income += incomeAmount(t);
    expenses += expenseAmount(t);
    savings += savingsAmount(t);
  }
  return { income, expenses, net: income - expenses, savings };
}

export interface CategoryBreakdownRow {
  category: string | null;
  income: number;
  expenses: number;
  savings: number;
  count: number;
}

/** Ingresos/gastos por categoría (sólo `currency`), de
 * mayor a menor -- la misma forma que `transactions/breakdown/` del servidor,
 * para la lista del mes, que ya está entera en el cliente. */
export function breakdownByCategory(
  transactions: Transaction[],
  currency: string,
): CategoryBreakdownRow[] {
  const rows = new Map<string | null, CategoryBreakdownRow>();
  for (const t of transactions) {
    if (t.currency !== currency || (t.type === 'transfer' && !t.savings_flow && !t.category) || t.refund_of) continue;
    let row = rows.get(t.category);
    if (!row) {
      row = { category: t.category, income: 0, expenses: 0, savings: 0, count: 0 };
      rows.set(t.category, row);
    }
    row.income += incomeAmount(t);
    row.expenses += expenseAmount(t);
    row.savings += savingsAmount(t);
    row.count += 1;
  }
  return [...rows.values()].sort((a, b) => breakdownWeight(b) - breakdownWeight(a));
}

/** Cuánto pesa una fila del desglose, para ordenarla y dibujar su barra. */
export function breakdownWeight(r: CategoryBreakdownRow): number {
  return r.income + r.expenses + Math.abs(r.savings);
}

/**
 * Totales de la moneda base a partir de los que calculó el servidor (todo lo
 * que cumple el filtro, no sólo lo cargado), restando las filas que se acaban
 * de deslizar-borrar y siguen esperando su «Deshacer» -- así el total baja al
 * instante, igual que la lista.
 */
export function totalsForCurrency(
  server: { currency: string; income: string; expenses: string; savings?: string }[] | undefined,
  currency: string,
  pending: Transaction[] = [],
): TypeTotals {
  const row = server?.find((r) => r.currency === currency);
  const gone = summarizeByType(pending.filter((t) => t.currency === currency));
  const income = Math.max(0, toNumber(row?.income) - gone.income);
  const expenses = Math.max(0, toNumber(row?.expenses) - gone.expenses);
  return { income, expenses, net: income - expenses, savings: toNumber(row?.savings) - gone.savings };
}

export interface DaySection {
  date: ISODate;
  data: Transaction[];
}

/**
 * Agrupa transacciones por día (`date`), manteniendo el orden de entrada
 * (el API ya las devuelve de más reciente a más antigua).
 */
export function groupByDay(transactions: Transaction[]): DaySection[] {
  const sections: DaySection[] = [];
  const index = new Map<string, DaySection>();
  for (const t of transactions) {
    let section = index.get(t.date);
    if (!section) {
      section = { date: t.date, data: [] };
      index.set(t.date, section);
      sections.push(section);
    }
    section.data.push(t);
  }
  return sections;
}

/**
 * Importe con el signo desde la perspectiva del saldo de `perspectiveWalletId`:
 * ingreso suma, gasto resta. Una transferencia resta (sale) salvo que se esté
 * mirando desde la cartera que la recibe, en cuyo caso suma.
 */
export function signedAmount(txn: Transaction, perspectiveWalletId?: string): number {
  const amount = toNumber(txn.amount);
  const isIncomingTransfer = txn.type === 'transfer' && perspectiveWalletId === txn.to_wallet;
  return txn.type === 'income' || isIncomingTransfer ? amount : -amount;
}

/**
 * Saldo de `perspectiveWalletId` inmediatamente después de cada movimiento
 * de su historial, para mostrarlo en la lista. `transactions` tiene que
 * venir completo (sin paginar) y en el orden que ya entrega el API (más
 * reciente primero) -- si falta algún movimiento entre medio, el resto de la
 * columna queda mal. Se camina hacia atrás desde `currentBalance` (el saldo
 * de HOY) restando el efecto de cada fila, así cada una queda con el saldo
 * de justo después de aplicarse.
 */
export function balanceAfterEach(
  transactions: Transaction[],
  currentBalance: number,
  perspectiveWalletId: string,
): Map<string, number> {
  const result = new Map<string, number>();
  let running = currentBalance;
  for (const t of transactions) {
    result.set(t.id, running);
    running -= signedAmount(t, perspectiveWalletId);
  }
  return result;
}

/**
 * Borrado optimista con "Deshacer" para deslizar una `TransactionRow`: la
 * fila desaparece al instante (`pendingDeleteIds`, para filtrar la lista que
 * se muestra) y se dispara un snackbar de unos segundos -- el DELETE real
 * sólo se manda si nadie lo deshace a tiempo (`onTimeout`).
 *
 * El snackbar es global y de un solo mensaje a la vez (ver `store/snackbar.ts`):
 * mostrar uno nuevo reemplaza al anterior SIN avisarle. Si se desliza un
 * segundo borrado mientras el primero todavía esperaba su "Deshacer", ese
 * primero se compromete (se borra de verdad) acá en vez de quedar oculto
 * para siempre en la lista sin llegar a borrarse.
 */
export function useSwipeDeleteTransactions() {
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(new Set());
  const pendingRef = useRef<string | null>(null);
  // El aviso también lo compromete al ser reemplazado: que no se mande dos veces.
  const committing = useRef(new Set<string>());
  const deleteTxn = useDeleteTransaction();
  const showSnackbar = useSnackbarStore((s) => s.show);

  function clear(id: string) {
    setPendingDeleteIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  async function commit(id: string) {
    if (committing.current.has(id)) return;
    committing.current.add(id);
    if (pendingRef.current === id) pendingRef.current = null;
    try {
      await deleteTxn.mutateAsync(id);
    } catch {
      committing.current.delete(id);
      haptics.error();
      clear(id);
    }
  }

  function onSwipeDelete(id: string) {
    if (pendingRef.current && pendingRef.current !== id) commit(pendingRef.current);

    pendingRef.current = id;
    setPendingDeleteIds((prev) => new Set(prev).add(id));
    showSnackbar({
      message: 'Movimiento eliminado.',
      actionLabel: 'Deshacer',
      onAction: () => {
        if (pendingRef.current === id) pendingRef.current = null;
        haptics.selection();
        clear(id);
      },
      onTimeout: () => commit(id),
    });
  }

  return { pendingDeleteIds, onSwipeDelete };
}
