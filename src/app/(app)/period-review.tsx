import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { usePeriodReview, useSetForwardCategoryBudget } from '@/api/queries';
import { useAssignableWallets } from '@/api/queries/lookups';
import type { ISODate, PeriodReview } from '@/api/types';
import { PeriodSwitcher } from '@/components/PeriodSwitcher';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { dismissModal, ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { todayISO } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { notifyError } from '@/lib/notifyError';
import { periodLabel, periodStart, previousPeriodStart } from '@/lib/periods';
import { transferToHref } from '@/lib/prefill';
import { toast } from '@/store/snackbar';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Cierre guiado: qué pasó en el período, qué hacer con lo que sobró y qué presupuesto
 * poner en el siguiente. */
export default function PeriodReviewScreen() {
  const params = useLocalSearchParams<{ period_start?: string }>();
  const ws = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));
  const period = ws?.budget_period ?? 'monthly';
  const weekStart = ws?.week_start_day ?? 0;
  const [override, setOverride] = useState<ISODate | null>(params.period_start ?? null);
  const current = periodStart(todayISO(), period, weekStart);
  const start = override ?? previousPeriodStart(current, period, weekStart);
  const review = usePeriodReview(start);

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Cierre de período" />
      <ScrollView contentContainerClassName="gap-4 py-2 pb-8">
        <PeriodSwitcher value={start} period={period} weekStart={weekStart} onChange={setOverride} clampToCurrent />
        {review.isLoading ? (
          <LoadingState />
        ) : review.isLoadingError || !review.data ? (
          <ErrorState error={review.error} onRetry={review.refetch} />
        ) : (
          <>
            <Summary data={review.data} />
            <Over data={review.data} />
            <Surplus data={review.data} />
            {/* `key`: al cambiar de período se empieza con todas marcadas. */}
            <Suggestions
              key={start}
              data={review.data}
              label={periodLabel(review.data.next_start, period).toLowerCase()}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Summary({ data }: { data: PeriodReview }) {
  const currency = data.base_currency;
  const net = toNumber(data.net);
  const previous = toNumber(data.previous_expenses);
  const change = previous > 0 ? toNumber(data.expenses) - previous : null;
  return (
    <Card title={data.is_closed ? 'Qué pasó' : 'Cómo va'}>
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
        {change != null && Math.abs(change) >= 1 ? (
          <Text className="text-text-muted text-xs">
            Gastaste <Money value={Math.abs(change)} currency={currency} tone="muted" className="text-xs" />{' '}
            {change > 0 ? 'más' : 'menos'} que el período anterior.
          </Text>
        ) : null}
      </View>
    </Card>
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

function Over({ data }: { data: PeriodReview }) {
  if (toNumber(data.budget.budgeted) <= 0) return null;
  if (data.over.length === 0) {
    return (
      <Card title="Dónde te pasaste">
        <Text className="text-text-muted text-sm">
          {data.is_closed ? 'En ninguna categoría. Bien ahí.' : 'Por ahora, en ninguna categoría.'}
        </Text>
      </Card>
    );
  }
  return (
    <Card title="Dónde te pasaste">
      <View className="gap-3">
        {data.over.map((r) => (
          <View key={r.category}>
            <Line
              label={r.category_name ?? 'Sin categoría'}
              value={r.amount}
              currency={data.base_currency}
              tone="expense"
            />
            {r.times > 1 ? (
              <Text className="text-text-muted text-xs">
                {r.times} de los últimos {data.periods_compared} períodos: quizás el monto queda corto.
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}

function Surplus({ data }: { data: PeriodReview }) {
  const { data: assignable } = useAssignableWallets();
  const wallets = assignable.filter((w) => w.currency === data.base_currency);
  const to = wallets.find((w) => w.purpose === 'savings');
  // Lo que sobró del presupuesto no siempre está en la cuenta: no proponer más que eso.
  const amount = Math.min(toNumber(data.surplus_total), Math.max(0, toNumber(data.net)));
  if (data.surplus.length === 0) return null;

  return (
    <Card title={data.is_closed ? 'Qué te sobró' : 'Qué te queda'}>
      <View className="gap-3">
        {data.surplus.slice(0, 5).map((r) => (
          <Line
            key={r.category}
            label={r.category_name ?? 'Sin categoría'}
            value={r.amount}
            currency={data.base_currency}
            tone="income"
          />
        ))}
        {data.surplus.length > 5 ? (
          <Text className="text-text-muted text-xs">y {data.surplus.length - 5} más</Text>
        ) : null}
        {data.is_closed ? (
          <Text className="text-text-muted text-xs">
            {data.rollover_surplus
              ? 'Se acumula solo en las categorías que acumulan. Si lo pasás a ahorro, poné en cero lo acumulado en Ajustar, para no contarlo dos veces.'
              : 'No se acumula: podés activarlo en Ajustar presupuesto.'}
          </Text>
        ) : null}
        {data.is_closed && amount >= 1 && to ? (
          <Button
            variant="ghost"
            label="Pasar a ahorro"
            onPress={() =>
              router.push(
                transferToHref(wallets, to.id, {
                  amount: amount.toFixed(2),
                  date: todayISO(),
                  note: 'Lo que sobró del presupuesto',
                }),
              )
            }
          />
        ) : null}
      </View>
    </Card>
  );
}

function Suggestions({ data, label }: { data: PeriodReview; label: string }) {
  const colors = useColors();
  const setBudget = useSetForwardCategoryBudget();
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const picked = data.suggestions.filter((s) => !skipped.has(s.category));

  function toggle(id: string) {
    haptics.selection();
    setSkipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function apply() {
    setSaving(true);
    try {
      for (const s of picked) {
        await setBudget.mutateAsync({
          category: s.category,
          amount: s.suggested,
          period_start: data.next_start,
        });
      }
      haptics.success();
      toast('Presupuesto actualizado.');
      dismissModal();
    } catch (err) {
      notifyError(err, 'No se pudieron guardar todos los montos.');
    } finally {
      setSaving(false);
    }
  }

  // A medias el promedio engaña: se sugiere con el período terminado.
  if (!data.is_closed) return null;
  return (
    <Card title={`Presupuesto para ${label}`}>
      {data.suggestions.length === 0 ? (
        <Text className="text-text-muted text-sm">
          Tus montos ya se parecen a lo que gastás. No hay nada que cambiar.
        </Text>
      ) : (
        <View className="gap-1">
          <Text className="text-text-muted mb-1 text-xs">
            {data.periods_compared > 1
              ? `Según tu promedio de los últimos ${data.periods_compared} períodos.`
              : 'Según lo que gastaste en este período.'}{' '}
            Vale desde ese período en adelante.
          </Text>
          {data.suggestions.map((s) => {
            const on = !skipped.has(s.category);
            return (
              <Pressable
                key={s.category}
                onPress={() => toggle(s.category)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={s.category_name ?? 'Sin categoría'}
                className="min-h-[48px] flex-row items-center gap-3 active:opacity-60"
              >
                <View
                  className={`h-5 w-5 items-center justify-center rounded-md border ${
                    on ? 'border-primary bg-primary' : 'border-border'
                  }`}
                >
                  {on ? <Icon name="check" size={12} color={colors.primaryFg} /> : null}
                </View>
                <Text className="text-text flex-1 text-sm" style={{ fontFamily: fonts.semibold }}>
                  {s.category_name ?? 'Sin categoría'}
                </Text>
                <Text className="text-text-muted text-xs">
                  <Money value={s.current} currency={data.base_currency} tone="muted" className="text-xs" />
                  {' → '}
                  <Money value={s.suggested} currency={data.base_currency} className="text-xs" />
                </Text>
              </Pressable>
            );
          })}
          <View className="mt-2">
            <Button
              label={picked.length === 1 ? 'Aplicar 1 cambio' : `Aplicar ${picked.length} cambios`}
              onPress={apply}
              loading={saving}
              disabled={picked.length === 0}
            />
          </View>
        </View>
      )}
    </Card>
  );
}
