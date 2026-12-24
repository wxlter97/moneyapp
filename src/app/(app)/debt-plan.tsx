import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useDebtPlan } from '@/api/queries';
import type { DebtPlan } from '@/api/types';
import { AmountInput } from '@/components/ui/AmountInput';
import { Card } from '@/components/ui/Card';
import { FormScroll } from '@/components/ui/FormScroll';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { addMonths, currentYearMonth, formatYearMonth } from '@/lib/date';
import { formatDuration, planSavings } from '@/lib/debtPlan';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { fonts } from '@/theme/typography';

type Strategy = 'avalanche' | 'snowball';

/** Qué deuda pagar primero, cuándo se termina y cuánto se ahorra en intereses. */
export default function DebtPlanScreen() {
  const [extra, setExtra] = useState('');
  const [debounced, setDebounced] = useState('0');
  const [strategy, setStrategy] = useState<Strategy>('avalanche');

  // Una consulta por pausa al tipear, no una por dígito.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(toNumber(extra).toFixed(2)), 350);
    return () => clearTimeout(t);
  }, [extra]);

  const q = useDebtPlan(debounced);
  const data = q.data;

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Plan de deudas" />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isLoadingError || !data ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : data.debts.length === 0 ? (
        <EmptyState
          title="Sin deudas"
          hint="No debés nada en tus tarjetas ni en carteras de deuda. Las cuotas a plazo que no vencieron no cuentan."
        />
      ) : (
        <FormScroll contentContainerClassName="gap-4 py-2">
          <Debts data={data} />
          <AmountInput
            label="¿Cuánto más podés pagar al mes?"
            value={extra}
            onChangeText={setExtra}
            currency={data.base_currency}
          />
          {data.debts.length > 1 ? (
            <View className="gap-2">
              <Segmented<Strategy>
                value={strategy}
                onChange={setStrategy}
                options={[
                  { value: 'avalanche', label: 'Menos intereses' },
                  { value: 'snowball', label: 'La más chica' },
                ]}
              />
              <Text className="text-text-muted text-xs">
                {strategy === 'avalanche'
                  ? 'Todo lo extra va a la deuda con la tasa más alta. Es la que menos cuesta.'
                  : 'Todo lo extra va a la deuda más chica. Cerrás una antes, aunque pagues algo más.'}
              </Text>
            </View>
          ) : null}
          <Result data={data} strategy={strategy} />
        </FormScroll>
      )}
    </Screen>
  );
}

function Debts({ data }: { data: DebtPlan }) {
  return (
    <Card title="Lo que debés">
      <Money value={data.total} currency={data.base_currency} tone="expense" className="text-2xl font-bold" />
      {data.debts.map((d) => (
        <Pressable
          key={d.wallet}
          onPress={() => {
            haptics.tap();
            router.push(`/wallet/${d.wallet}`);
          }}
          accessibilityRole="button"
          accessibilityHint="Abre la cartera para editarla"
          className="mt-2 border-t border-border/30 pt-3 active:opacity-60"
        >
          <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
            <Text className="text-text shrink text-sm" style={{ fontFamily: fonts.semibold }}>
              {d.name}
            </Text>
            <Money value={d.balance} currency={data.base_currency} className="text-sm" />
          </View>
          <Text className="text-text-muted text-xs">
            {d.interest_rate == null ? 'Sin tasa' : `${toNumber(d.interest_rate)}% anual`} · mínimo{' '}
            <Money value={d.minimum} currency={data.base_currency} tone="muted" className="text-xs" />
            {d.minimum_estimated ? ' (estimado)' : ''}
          </Text>
        </Pressable>
      ))}
      {data.missing_rate ? (
        <Text className="text-warning mt-3 text-xs">
          Hay deudas sin tasa de interés: se cuentan como si no cobraran. Tocalas para ponérsela.
        </Text>
      ) : null}
    </Card>
  );
}

function Result({ data, strategy }: { data: DebtPlan; strategy: Strategy }) {
  const plan = data[strategy];
  if (!plan) return null;
  if (plan.months == null) {
    return (
      <Card title="Así no se termina">
        <Text className="text-text-muted text-sm">
          Los intereses crecen más rápido que lo que pagás. Probá con un monto extra más alto.
        </Text>
      </Card>
    );
  }
  const currency = data.base_currency;
  const now = currentYearMonth();
  const saved = planSavings(data.minimums_only, plan);
  return (
    <Card title="Tu plan">
      <Text className="text-text text-lg" style={{ fontFamily: fonts.bold }}>
        Terminás en {formatYearMonth(addMonths(now, plan.months)).toLowerCase()}
      </Text>
      <Text className="text-text-muted text-sm">
        {formatDuration(plan.months)}, pagando{' '}
        <Money value={toNumber(data.minimums) + toNumber(data.extra)} currency={currency} tone="muted" /> al
        mes. Intereses: <Money value={plan.interest} currency={currency} tone="muted" />.
      </Text>
      {saved?.never ? (
        <Text className="text-income mt-2 text-sm">Pagando sólo los mínimos no terminarías nunca.</Text>
      ) : saved && (saved.interest >= 1 || saved.months > 0) ? (
        <Text className="text-income mt-2 text-sm">
          Contra pagar sólo los mínimos, ahorrás{' '}
          <Money value={saved.interest} currency={currency} tone="income" /> en intereses
          {saved.months > 0 ? ` y ${formatDuration(saved.months)}` : ''}.
        </Text>
      ) : null}
      <View className="mt-3 gap-2">
        {plan.order.map((o, i) => (
          <View key={o.wallet} className="flex-row flex-wrap items-baseline justify-between gap-x-3">
            <Text className="text-text shrink text-sm">
              {i + 1}. {o.name}
            </Text>
            <Text className="text-text-muted text-xs">
              lista en {formatYearMonth(addMonths(now, o.month)).toLowerCase()}
            </Text>
          </View>
        ))}
      </View>
      <Text className="text-text-muted mt-3 text-xs">
        Es una estimación: supone que no sumás compras nuevas y que las tasas no cambian.
      </Text>
    </Card>
  );
}
