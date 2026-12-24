import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useYearReview } from '@/api/queries';
import type { YearReview } from '@/api/types';
import { CashflowChart } from '@/components/CashflowChart';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { currentYearMonth, formatShortDate, formatYearMonth, todayISO } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { yearToReview } from '@/lib/yearReview';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** El año en números: cuánto entró y salió, en qué se fue y qué meses pesaron más. */
export default function YearReviewScreen() {
  const params = useLocalSearchParams<{ year?: string }>();
  const thisYear = currentYearMonth().year;
  const [year, setYear] = useState(
    Number(params.year) || (yearToReview(todayISO()) ?? thisYear),
  );
  const q = useYearReview(year);

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Resumen del año" />
      <ScrollView contentContainerClassName="gap-4 py-2 pb-8">
        <View className="flex-row items-center justify-between rounded-xl border border-border bg-surface px-2 py-2">
          <IconButton
            icon="chevron-left"
            accessibilityLabel="Año anterior"
            onPress={() => setYear((y) => y - 1)}
          />
          <Text className="text-text text-base" style={{ fontFamily: fonts.semibold }}>
            {year}
          </Text>
          <IconButton
            icon="chevron-right"
            accessibilityLabel="Año siguiente"
            disabled={year >= thisYear}
            onPress={() => setYear((y) => y + 1)}
          />
        </View>
        {q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError || !q.data ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : q.data.transactions === 0 ? (
          <EmptyState title={`Sin movimientos en ${year}`} />
        ) : (
          <Body data={q.data} />
        )}
      </ScrollView>
    </Screen>
  );
}

function Body({ data }: { data: YearReview }) {
  const colors = useColors();
  const currency = data.base_currency;
  const net = toNumber(data.net);
  const expenses = toNumber(data.expenses);
  const previous = toNumber(data.previous_expenses);
  const change = previous > 0 ? Math.round(((expenses - previous) / previous) * 100) : null;
  const monthName = (month: number) =>
    formatYearMonth({ year: data.year, month }).replace(/\s+\d{4}$/, '').toLowerCase();

  return (
    <>
      <Card title={data.is_closed ? 'Cómo te fue' : 'Cómo vas'}>
        <View className="gap-2">
          <Line label="Entró" value={data.income} currency={currency} tone="income" />
          <Line label="Gastaste" value={data.expenses} currency={currency} tone="expense" />
          {toNumber(data.savings) !== 0 ? (
            <Line label="Ahorraste" value={data.savings} currency={currency} />
          ) : null}
          <View className="h-px bg-border/30" />
          <Line
            label={net >= 0 ? 'Te quedó' : 'Gastaste más de lo que entró'}
            value={Math.abs(net)}
            currency={currency}
            tone={net >= 0 ? 'income' : 'expense'}
          />
          {change != null ? (
            <Text className="text-text-muted text-xs">
              {change === 0
                ? 'Gastaste casi lo mismo que '
                : `Gastaste ${Math.abs(change)}% ${change > 0 ? 'más' : 'menos'} que `}
              {data.is_closed ? `en ${data.year - 1}.` : `a esta altura de ${data.year - 1}.`}
            </Text>
          ) : null}
        </View>
      </Card>

      <Card title="Mes a mes">
        <CashflowChart points={data.months} />
        <View className="mt-3 flex-row justify-center gap-5">
          <Legend color={colors.income} label="Ingresos" />
          <Legend color={colors.expense} label="Gastos" />
        </View>
        {data.priciest_month ? (
          <Text className="text-text-muted mt-3 text-sm">
            {data.is_closed ? 'El' : 'Sin contar este mes, el'} mes que más gastaste fue {monthName(data.priciest_month)}
            {data.best_month && data.best_month !== data.priciest_month
              ? `, y en el que más te quedó, ${monthName(data.best_month)}`
              : ''}
            .
          </Text>
        ) : null}
      </Card>

      {data.categories.length > 0 ? (
        <Card title="En qué se fue">
          <View className="gap-3">
            {data.categories.map((c) => (
              <View key={c.category} className="gap-1.5">
                <Line label={c.category_name ?? 'Sin categoría'} value={c.spent} currency={currency} />
                <ProgressBar progress={expenses > 0 ? toNumber(c.spent) / expenses : 0} />
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {data.biggest.length > 0 ? (
        <Card title="Tus gastos más grandes">
          {data.biggest.map((b, i) => (
            <Pressable
              key={b.id}
              onPress={() => {
                haptics.tap();
                router.push(`/transaction/${b.id}`);
              }}
              accessibilityRole="button"
              className={`flex-row items-center justify-between gap-3 py-3 active:opacity-60 ${
                i > 0 ? 'border-t border-border/30' : ''
              }`}
            >
              <View className="flex-1">
                <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
                  {b.name || 'Sin descripción'}
                </Text>
                <Text className="text-text-muted text-xs">{formatShortDate(b.date)}</Text>
              </View>
              <Money value={b.amount} currency={currency} className="text-sm" />
            </Pressable>
          ))}
        </Card>
      ) : null}
      <Text className="text-text-muted self-center text-xs">
        {data.transactions === 1 ? '1 movimiento' : `${data.transactions} movimientos`} en {data.year}
      </Text>
    </>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      <Text className="text-text-muted text-xs">{label}</Text>
    </View>
  );
}

function Line({
  label,
  value,
  currency,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  currency: string;
  tone?: 'default' | 'income' | 'expense';
}) {
  return (
    <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
      <Text className="text-text shrink text-sm">{label}</Text>
      <Money value={value} currency={currency} tone={tone} className="text-sm" />
    </View>
  );
}
