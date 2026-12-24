import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useInfiniteTransactions, useWallet, useWalletPeriodSummary } from '@/api/queries';
import { useCategoryMap, useWalletMap } from '@/api/queries/lookups';
import { DayHeader } from '@/components/DayHeader';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { WalletCardSpendingCard } from '@/components/WalletCardSpendingCard';
import { WalletPeriodCard } from '@/components/WalletPeriodCard';
import { TransactionRow } from '@/components/TransactionRow';
import { WalletRewardsCard } from '@/components/WalletRewardsCard';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { LoadMoreFooter } from '@/components/ui/LoadMoreFooter';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { usePullRefresh } from '@/components/ui/PullRefresh';
import { Screen } from '@/components/ui/Screen';
import { TransactionListSkeleton } from '@/components/ui/Skeleton';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { cutoffFor, cycleRange, formatCycleRange, type CycleRange } from '@/lib/cardPayment';
import { formatShortDate, monthRange, todayISO } from '@/lib/date';
import { useCurrentMonth } from '@/lib/useCurrentMonth';
import { haptics } from '@/lib/haptics';
import { balanceAfterEach, groupByDay, useSwipeDeleteTransactions } from '@/lib/transactions';
import { toNumber } from '@/lib/money';
import { flattenPages, usePagedScroll } from '@/lib/pagedList';
import { useColors } from '@/theme';

type Scope = 'cycle' | 'month' | 'all';

/** Historial de movimientos de una cartera: se llega acá tocando su fila
 * (Dashboard o Carteras). Por mes (default) muestra el extracto del mes --
 * saldo inicial → entradas → salidas → saldo final, vs. el mes anterior --
 * y sólo sus movimientos; "Todo" es el historial completo de siempre. En
 * una tarjeta con día de corte, el default es "Por estado": el ciclo de
 * facturación (corte a corte) en vez del mes calendario, y en "Todo" cada
 * tramo lleva el corte en el que cae.
 * Editar la cartera queda un toque más lejos, en el lápiz de la cabecera. */
export default function WalletTransactionsScreen() {
  const colors = useColors();
  const { wallet: walletId } = useLocalSearchParams<{ wallet: string }>();
  const walletQ = useWallet(walletId);
  const billingDay = walletQ.data?.kind === 'credit' ? walletQ.data.billing_cycle_day : null;
  const [chosenScope, setScope] = useState<Scope | null>(null);
  // Mientras no se elige, una tarjeta con corte arranca "Por estado".
  const scope: Scope = chosenScope ?? (billingDay ? 'cycle' : 'month');
  const [month, setMonth] = useCurrentMonth();
  const [cycleOffset, setCycleOffset] = useState(0);
  const cycle = useMemo(
    () => (billingDay ? cycleRange(billingDay, cycleOffset) : null),
    [billingDay, cycleOffset],
  );
  const range = useMemo(
    () => (scope === 'cycle' && cycle ? { from: cycle.from, to: cycle.to } : monthRange(month)),
    [scope, cycle, month],
  );
  const byMonth = scope !== 'all';
  const periodQ = useWalletPeriodSummary(byMonth ? walletId : undefined, range.from, range.to);
  const query = useInfiniteTransactions(
    byMonth ? { wallet: walletId, date_after: range.from, date_before: range.to } : { wallet: walletId },
  );
  const paged = usePagedScroll(query);
  const { map: categories } = useCategoryMap();
  const { map: wallets } = useWalletMap();
  // Una cartera que agrupa a otras no tiene saldo propio que comparar.
  const isGroup = [...wallets.values()].some((w) => w.parent === walletId);
  const { pendingDeleteIds, onSwipeDelete } = useSwipeDeleteTransactions();

  const allItems = useMemo(() => flattenPages(query.data), [query.data]);
  // Saldo de la cartera justo después de cada movimiento -- se camina hacia
  // atrás desde el saldo de hoy (o, por mes, desde el saldo al cierre de ese
  // mes: el movimiento más reciente de la lista ya no es el último de todos). La lista llega paginada, de lo más reciente
  // a lo más antiguo, así que cada fila cargada ya tiene su saldo correcto sin
  // necesitar las que faltan (son más viejas). SIN filtrar los pendientes de
  // deshacer: el saldo de hoy todavía los incluye hasta que el borrado se
  // confirme de verdad.
  const endBalance = byMonth ? periodQ.data?.closing_balance : walletQ.data?.current_balance;
  const periodMatches =
    !byMonth || (periodQ.data?.date_after === range.from && periodQ.data?.date_before === range.to);
  const balances = useMemo(
    () =>
      walletId && endBalance != null && periodMatches
        ? balanceAfterEach(allItems, toNumber(endBalance), walletId)
        : new Map<string, number>(),
    [allItems, endBalance, periodMatches, walletId],
  );
  // Recién acá se ocultan las filas deslizadas-a-borrar -- después de
  // calcular `balances` contra el historial completo.
  const items = useMemo(
    () => allItems.filter((t) => !pendingDeleteIds.has(t.id)),
    [allItems, pendingDeleteIds],
  );
  const days = useMemo(() => groupByDay(items), [items]);

  const refresh = usePullRefresh(query.isFetching && !query.isLoading, () => {
    void query.refetch();
    if (byMonth) void periodQ.refetch();
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader
        title={walletQ.data?.name ?? 'Cartera'}
        right={
          <View className="flex-row items-center gap-2">
            {walletQ.data?.billing_cycle_day ? (
              <IconButton
                icon="receipt"
                size={32}
                iconSize={14}
                color={colors.textMuted}
                onPress={() => router.push(`/statement/${walletId}`)}
                accessibilityLabel="Ver estado de cuenta"
                className="rounded-full bg-surface-2 active:opacity-70"
              />
            ) : null}
            {walletQ.data?.card_product ? (
              <IconButton
                icon="gift"
                size={32}
                iconSize={14}
                color={colors.textMuted}
                onPress={() => router.push(`/loyalty/${walletId}`)}
                accessibilityLabel="Ver recompensas"
                className="rounded-full bg-surface-2 active:opacity-70"
              />
            ) : null}
            <IconButton
              icon="pencil"
              size={32}
              iconSize={14}
              color={colors.textMuted}
              onPress={() => router.push(`/wallet/${walletId}`)}
              accessibilityLabel="Editar cartera"
              className="rounded-full bg-surface-2 active:opacity-70"
            />
          </View>
        }
      />
      <ScrollView
        contentContainerClassName="gap-3 py-2"
        refreshControl={refresh}
        onScroll={paged.onScroll}
        scrollEventThrottle={paged.scrollEventThrottle}
      >
        {walletQ.data ? <WalletRewardsCard wallet={walletQ.data} /> : null}
        {walletQ.data && !isGroup ? (
          <Pressable
            onPress={() => {
              haptics.tap();
              router.push(`/wallet-reconcile?wallet=${walletId}`);
            }}
            accessibilityRole="button"
            hitSlop={8}
            className="flex-row items-center justify-center gap-1.5 active:opacity-60"
          >
            <Icon name="check" size={12} color={colors.primary} />
            <Text className="text-primary text-xs">Cuadrar con el saldo del banco</Text>
          </Pressable>
        ) : null}
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            ...(billingDay ? [{ value: 'cycle' as const, label: 'Por estado' }] : []),
            { value: 'month', label: 'Por mes' },
            { value: 'all', label: 'Todo' },
          ]}
        />
        {byMonth ? (
          <>
            {scope === 'cycle' && cycle ? (
              <CycleSwitcher
                cycle={cycle}
                offset={cycleOffset}
                onChange={setCycleOffset}
                onOpenStatement={() => router.push(`/statement/${walletId}`)}
              />
            ) : (
              <MonthSwitcher value={month} onChange={setMonth} />
            )}
            {periodQ.data && walletQ.data ? (
              <WalletPeriodCard summary={periodQ.data} currency={walletQ.data.currency} />
            ) : null}
            {walletQ.data?.extra_cards?.length ? (
              <WalletCardSpendingCard wallet={walletQ.data} from={range.from} to={range.to} />
            ) : null}
          </>
        ) : null}
        {query.isLoading ? (
          <>
            <TransactionListSkeleton />
            <TransactionListSkeleton rows={2} />
          </>
        ) : query.isLoadingError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Sin movimientos"
            hint={
              byMonth
                ? 'No hay transacciones en esta cartera este mes.'
                : 'Todavía no hay transacciones en esta cartera.'
            }
          />
        ) : (
          days.map((day, idx) => (
            <View key={day.date}>
              {scope === 'all' && billingDay ? (
                <CutoffDivider
                  cutoff={cutoffFor(billingDay, day.date)}
                  previous={idx > 0 ? cutoffFor(billingDay, days[idx - 1]!.date) : null}
                />
              ) : null}
              <DayHeader date={day.date} />
              <View className="overflow-hidden rounded-3xl border border-border/60 bg-surface/95 px-4">
                {day.data.map((item, i) => (
                  <View key={item.id}>
                    {i > 0 ? <View className="h-px bg-border/30" /> : null}
                    <TransactionRow
                      txn={item}
                      category={item.category ? categories.get(item.category) : undefined}
                      wallet={wallets.get(item.wallet)}
                      toWallet={item.to_wallet ? wallets.get(item.to_wallet) : undefined}
                      perspectiveWalletId={walletId}
                      balanceAfter={balances.get(item.id)}
                      onPress={() => router.push(`/transaction/${item.id}`)}
                      onSwipeDelete={() => onSwipeDelete(item.id)}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
        <LoadMoreFooter
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          onLoadMore={paged.loadMore}
        />
      </ScrollView>
    </Screen>
  );
}

/** Navega entre ciclos de facturación (corte a corte) de una tarjeta. */
function CycleSwitcher({
  cycle,
  offset,
  onChange,
  onOpenStatement,
}: {
  cycle: CycleRange;
  offset: number;
  onChange: (offset: number) => void;
  onOpenStatement: () => void;
}) {
  const colors = useColors();
  const move = (delta: number) => {
    haptics.selection();
    onChange(offset + delta);
  };
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between rounded-xl border border-border bg-surface px-2 py-2">
        <IconButton
          icon="chevron-left"
          size={32}
          iconSize={14}
          color={colors.textMuted}
          onPress={() => move(-1)}
          accessibilityLabel="Estado anterior"
        />
        <View className="items-center">
          <Text className="text-text text-sm font-semibold">
            {cycle.open ? `Va al corte del ${formatShortDate(cycle.to)}` : `Estado del corte ${formatShortDate(cycle.to)}`}
          </Text>
          <Text className="text-text-muted text-[11px]">
            {formatCycleRange(cycle)}
            {cycle.open ? ' · en curso' : ''}
          </Text>
        </View>
        <IconButton
          icon="chevron-right"
          size={32}
          iconSize={14}
          color={offset >= 0 ? colors.border : colors.textMuted}
          onPress={() => move(1)}
          disabled={offset >= 0}
          accessibilityLabel="Estado siguiente"
        />
      </View>
      <Pressable
        onPress={onOpenStatement}
        accessibilityRole="button"
        className="flex-row items-center justify-center gap-1 active:opacity-60"
      >
        <Icon name="receipt" size={12} color={colors.primary} />
        <Text className="text-primary text-xs">Ver estado de cuenta y cuánto pagar</Text>
      </Pressable>
    </View>
  );
}

/** En "Todo" de una tarjeta: marca dónde empieza cada estado (los días van
 * del más reciente al más antiguo). */
function CutoffDivider({ cutoff, previous }: { cutoff: string; previous: string | null }) {
  if (cutoff === previous) return null;
  const open = cutoff > todayISO();
  return (
    <View className="mb-1 mt-3 flex-row items-center gap-2">
      <View className="h-px flex-1 bg-border" />
      <Text className="text-text-muted text-[11px] uppercase tracking-wide">
        {open ? `Va al corte del ${formatShortDate(cutoff)}` : `Estado del corte ${formatShortDate(cutoff)}`}
      </Text>
      <View className="h-px flex-1 bg-border" />
    </View>
  );
}
