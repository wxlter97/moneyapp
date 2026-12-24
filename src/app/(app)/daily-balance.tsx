import { ScrollView, Text, View } from 'react-native';

import { useDailyBalance } from '@/api/queries';
import type { DailyBalance } from '@/api/types';
import { BalanceChart } from '@/components/BalanceChart';
import { Card } from '@/components/ui/Card';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { lowPoint, whenLabel } from '@/lib/dailyBalance';
import { formatShortDate } from '@/lib/date';
import { toNumber } from '@/lib/money';
import { fonts } from '@/theme/typography';

/** Con cuánto se termina cada uno de los próximos 30 días. */
export default function DailyBalanceScreen() {
  const q = useDailyBalance();
  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Saldo día a día" />
      <ScrollView contentContainerClassName="gap-4 py-2 pb-8">
        {q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError || !q.data ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : (
          <Body data={q.data} />
        )}
      </ScrollView>
    </Screen>
  );
}

function Body({ data }: { data: DailyBalance }) {
  const currency = data.base_currency;
  const low = lowPoint(data);
  const balance = toNumber(low.balance);
  const today = data.days[0].date;
  const withEvents = data.days.filter((d) => d.events.length > 0);
  const estimated = withEvents.some((d) => d.events.some((e) => e.estimated));

  return (
    <>
      <Card title={data.next_income ? 'Hasta tu próximo ingreso' : 'Los próximos 30 días'}>
        <Text className="text-text text-xl" style={{ fontFamily: fonts.bold }}>
          {balance < 0 ? 'Te faltan ' : 'Lo más bajo: '}
          <Money
            value={Math.abs(balance)}
            currency={currency}
            tone={balance < 0 ? 'expense' : 'default'}
            className="text-xl font-bold"
          />
        </Text>
        <Text className="text-text-muted mb-3 text-sm">
          {capitalize(whenLabel(low.date, today, data.next_income?.date))}.
        </Text>
        <BalanceChart days={data.days} lowest={low.date} />
        <Text className="text-text-muted mt-3 text-xs">
          Empieza con los <Money value={data.start_balance} currency={currency} tone="muted" className="text-xs" /> que
          tenés hoy en tus cuentas de gasto
          {data.daily_pace == null ? (
            '. Con una semana de movimientos voy a contar también tu gasto diario.'
          ) : (
            <>
              {' '}
              y resta unos <Money value={data.daily_pace} currency={currency} tone="muted" className="text-xs" /> por día,
              tu gasto habitual desde esas cuentas.
            </>
          )}
        </Text>
      </Card>

      <Card title="Qué entra y qué sale">
        {withEvents.length === 0 ? (
          <Text className="text-text-muted text-sm">
            No hay nada programado. Agregá tu sueldo y tus pagos en Recurrentes para que esto sea útil.
          </Text>
        ) : (
          <View className="gap-4">
            {withEvents.map((d) => (
              <View key={d.date} className="gap-1">
                <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
                  <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                    {d.date === today ? 'Hoy' : formatShortDate(d.date)}
                  </Text>
                  <Text className="text-text-muted text-xs">
                    quedan{' '}
                    <Money
                      value={d.balance}
                      currency={currency}
                      tone={toNumber(d.balance) < 0 ? 'expense' : 'muted'}
                      className="text-xs"
                    />
                  </Text>
                </View>
                {d.events.map((e, i) => (
                  <View key={i} className="flex-row flex-wrap items-baseline justify-between gap-x-3">
                    <Text className="text-text-muted shrink text-sm">
                      {e.description}
                      {e.estimated ? ' (hasta ahora)' : ''}
                    </Text>
                    <Money
                      value={e.amount}
                      currency={currency}
                      signed
                      tone={toNumber(e.amount) > 0 ? 'income' : 'default'}
                      className="text-sm"
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}
        <Text className="text-text-muted mt-4 text-xs">
          {estimated
            ? 'Los pagos marcados «hasta ahora» son lo que llevás en la tarjeta: si seguís comprando con ella, van a ser más altos.'
            : 'Lo que compres con tarjeta no se ve acá hasta que toque pagarla.'}
        </Text>
      </Card>
    </>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
