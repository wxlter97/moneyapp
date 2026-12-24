import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useFixedCosts, useSetReserve, useUpdateRecurringExpense } from '@/api/queries';
import { RECURRENCE_LABEL, type FixedCost, type FixedCosts, type PriceIncrease } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatShortDate } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { notifyError } from '@/lib/notifyError';
import { toast } from '@/store/snackbar';
import { fonts } from '@/theme/typography';

const PER_PERIOD: Record<FixedCosts['budget_period'], string> = {
  daily: 'por día',
  weekly: 'por semana',
  biweekly: 'por quincena',
  monthly: 'por mes',
  yearly: 'por año',
};

/** Suscripciones y pagos fijos: cuánto suman, cuáles subieron y cuánto apartar para los
 * que llegan una vez al año. */
export default function FixedCostsScreen() {
  const q = useFixedCosts();
  const data = q.data;
  const occasional = data?.items.filter((i) => i.reserve != null) ?? [];

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Pagos fijos" />
      <ScrollView contentContainerClassName="gap-4 py-2 pb-8">
        {q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError || !data ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : data.items.length === 0 && data.price_increases.length === 0 ? (
          <>
            <EmptyState
              title="Sin pagos fijos"
              hint="Agregá tus suscripciones, la renta o el seguro como recurrentes para ver cuánto suman."
            />
            <Button label="Ir a Recurrentes" onPress={() => router.push('/recurring')} />
          </>
        ) : (
          <>
            <Card title="Cuánto suman">
              <View className="flex-row flex-wrap items-baseline gap-x-2">
                <Money value={data.monthly} currency={data.base_currency} className="text-2xl font-bold" />
                <Text className="text-text-muted text-sm">al mes</Text>
              </View>
              <Text className="text-text-muted mt-1 text-sm">
                <Money value={data.yearly} currency={data.base_currency} tone="muted" /> al año
              </Text>
            </Card>

            {data.price_increases.map((p) => (
              <PriceIncreaseCard key={p.key} item={p} />
            ))}

            {occasional.length > 0 ? (
              <Card title="No llegan todos los períodos">
                <Text className="text-text-muted mb-1 text-xs">
                  Apartá una parte en cada período para que no te caigan de golpe. Se suma al
                  presupuesto de su categoría y se acumula ahí.
                </Text>
                {occasional.map((i, index) => (
                  <Occasional
                    key={i.id}
                    item={i}
                    currency={data.base_currency}
                    per={PER_PERIOD[data.budget_period]}
                    divider={index > 0}
                  />
                ))}
              </Card>
            ) : null}

            {data.items.length > 0 ? (
              <Card title="Del más caro al más barato">
                {data.items.map((i, index) => (
                  <Pressable
                    key={i.id}
                    onPress={() => {
                      haptics.tap();
                      router.push(`/recurring/${i.id}`);
                    }}
                    accessibilityRole="button"
                    className={`flex-row items-center gap-3 py-3 active:opacity-60 ${
                      index > 0 ? 'border-t border-border/30' : ''
                    }`}
                  >
                    <View className="flex-1">
                      <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                        {i.name}
                      </Text>
                      <Text className="text-text-muted text-xs">
                        <Money value={i.amount} currency={data.base_currency} tone="muted" className="text-xs" />{' '}
                        {RECURRENCE_LABEL[i.frequency].toLowerCase()}
                      </Text>
                    </View>
                    <View className="items-end">
                      <Money value={i.yearly} currency={data.base_currency} className="text-sm" />
                      <Text className="text-text-muted text-xs">al año</Text>
                    </View>
                  </Pressable>
                ))}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function PriceIncreaseCard({ item }: { item: PriceIncrease }) {
  const update = useUpdateRecurringExpense();
  const { recurring } = item;

  async function apply(id: string) {
    try {
      await update.mutateAsync({ id, input: { amount: item.new_amount } });
      haptics.success();
      toast('Recurrente actualizado.');
    } catch (err) {
      notifyError(err, 'No se pudo actualizar el recurrente.');
    }
  }

  return (
    <Card title={`${item.name} subió`}>
      <Text className="text-text-muted text-sm">
        De <Money value={item.old_amount} currency={item.currency} tone="muted" /> a{' '}
        <Money value={item.new_amount} currency={item.currency} tone="expense" />, desde el{' '}
        {formatShortDate(item.date)}.
      </Text>
      {recurring ? (
        <View className="mt-3">
          <Button
            variant="ghost"
            label="Actualizar el recurrente"
            onPress={() => apply(recurring)}
            loading={update.isPending}
          />
        </View>
      ) : null}
    </Card>
  );
}

function Occasional({
  item,
  currency,
  per,
  divider,
}: {
  item: FixedCost;
  currency: string;
  per: string;
  divider: boolean;
}) {
  const reserve = useSetReserve();

  async function toggle() {
    haptics.tap();
    try {
      await reserve.mutateAsync({ id: item.id, enabled: !item.is_reserved });
      haptics.success();
      toast(item.is_reserved ? 'Ya no se aparta.' : `Sumado al presupuesto de ${item.category_name}.`);
    } catch (err) {
      notifyError(err, 'No se pudo cambiar.');
    }
  }

  return (
    <View className={`gap-2 py-3 ${divider ? 'border-t border-border/30' : ''}`}>
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
        <Text className="text-text shrink text-sm" style={{ fontFamily: fonts.semibold }}>
          {item.name}
        </Text>
        <Text className="text-text-muted text-xs">
          <Money value={item.amount} currency={currency} tone="muted" className="text-xs" /> el{' '}
          {formatShortDate(item.next_due_date)}
        </Text>
      </View>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-text-muted flex-1 text-xs">
          {item.is_reserved ? 'Estás apartando ' : 'Apartá '}
          <Money value={item.reserve} currency={currency} className="text-xs" /> {per}
        </Text>
        <Pressable
          onPress={toggle}
          disabled={reserve.isPending}
          accessibilityRole="button"
          accessibilityLabel={`${item.is_reserved ? 'Dejar de apartar' : 'Apartar'}: ${item.name}`}
          hitSlop={6}
          className="min-h-[36px] justify-center rounded-full bg-surface-2 px-4 active:opacity-60"
        >
          <Text
            className={`text-xs ${item.is_reserved ? 'text-text-muted' : 'text-primary'}`}
            style={{ fontFamily: fonts.semibold }}
          >
            {item.is_reserved ? 'Dejar de apartar' : 'Apartar'}
          </Text>
        </Pressable>
      </View>
      {!item.is_reserved && toNumber(item.first_shortfall) >= 1 ? (
        <Text className="text-text-muted text-xs">
          La primera vez te faltarían{' '}
          <Money value={item.first_shortfall} currency={currency} className="text-xs" />: no da el tiempo
          para juntarlo todo.
        </Text>
      ) : null}
    </View>
  );
}
