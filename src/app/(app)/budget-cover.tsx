import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { errorMessage } from '@/api/errors';
import { useBudgetReport, useCoverBudget } from '@/api/queries';
import { AmountInput } from '@/components/ui/AmountInput';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormScroll } from '@/components/ui/FormScroll';
import { Icon } from '@/components/ui/Icon';
import { dismissModal, ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { budgetLimit, coverSources } from '@/lib/budgetState';
import { haptics } from '@/lib/haptics';
import { formatMoney, toNumber } from '@/lib/money';
import { useSnackbarStore } from '@/store/snackbar';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Tapa el exceso de una categoría con el presupuesto que le queda a otra. */
export default function BudgetCoverScreen() {
  const { category = '', period_start } = useLocalSearchParams<{
    category: string;
    period_start?: string;
  }>();
  const colors = useColors();
  const currency = useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.base_currency ?? 'USD',
  );
  const report = useBudgetReport(period_start);
  const cover = useCoverBudget();
  const show = useSnackbarStore((s) => s.show);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => report.data?.rows ?? [], [report.data]);
  const target = rows.find((r) => r.category === category);
  const excess = target ? toNumber(target.spent) - budgetLimit(target) : 0;
  const sources = useMemo(() => coverSources(rows, category), [rows, category]);
  // Ya elegida la que más tiene: lo normal es sólo confirmar.
  const source = sources.find((s) => s.row.category === picked) ?? sources[0];
  const suggested = source ? Math.min(excess, source.available) : 0;
  const amount = typed ?? suggested.toFixed(2);
  const value = toNumber(amount);
  const tooMuch = !!source && value > source.available + 0.001;

  async function submit() {
    if (!source || !report.data) return;
    setError(null);
    const move = {
      from_category: source.row.category,
      to_category: category,
      amount: value.toFixed(2),
      period_start: report.data.period_start,
    };
    try {
      await cover.mutateAsync(move);
    } catch (err) {
      haptics.error();
      setError(errorMessage(err, 'No se pudo mover el presupuesto.'));
      return;
    }
    haptics.success();
    dismissModal();
    show({
      message: `${target?.category_name}: ${formatMoney(value, currency)} más este período.`,
      actionLabel: 'Deshacer',
      onAction: () =>
        cover
          .mutateAsync({ ...move, from_category: move.to_category, to_category: move.from_category })
          .catch(() => show({ message: 'No se pudo deshacer.' })),
    });
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title={`Cubrir ${target?.category_name ?? ''}`.trim()} />
      {report.isLoading ? (
        <LoadingState />
      ) : report.isLoadingError ? (
        <ErrorState error={report.error} onRetry={report.refetch} />
      ) : excess <= 0 ? (
        <EmptyState title="Ya está cubierta" hint="Esta categoría no se pasó de su presupuesto." />
      ) : !source ? (
        <EmptyState
          title="No hay de dónde sacar"
          hint="A ninguna otra categoría le queda presupuesto en este período."
        />
      ) : (
        <FormScroll contentContainerClassName="gap-4 py-2">
          <Text className="text-text-muted text-sm">
            Te pasaste <Money value={excess} currency={currency} tone="expense" />. Elegí de qué
            categoría sacarlos. Sólo cambia este período.
          </Text>

          <Card title="Sacar de">
            {sources.map((s, i) => {
              const selected = s.row.category === source.row.category;
              return (
                <Pressable
                  key={s.row.category}
                  onPress={() => {
                    haptics.selection();
                    setPicked(s.row.category);
                    setTyped(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  className={`min-h-[48px] flex-row items-center gap-3 active:opacity-60 ${
                    i > 0 ? 'border-t border-border/30' : ''
                  }`}
                >
                  <View className="w-5 items-center">
                    {selected ? <Icon name="check" size={16} color={colors.primary} /> : null}
                  </View>
                  <Text className="text-text flex-1 text-sm" style={{ fontFamily: fonts.semibold }}>
                    {s.row.category_name ?? 'Sin categoría'}
                  </Text>
                  <Text className="text-text-muted text-xs">
                    quedan <Money value={s.available} currency={currency} tone="muted" className="text-xs" />
                  </Text>
                </Pressable>
              );
            })}
          </Card>

          <AmountInput label="Cuánto" value={amount} onChangeText={setTyped} currency={currency} />
          {tooMuch ? (
            <Text className="text-expense text-sm">
              A {source.row.category_name} le quedan {formatMoney(source.available, currency)}.
            </Text>
          ) : value < excess - 0.001 ? (
            <Text className="text-text-muted text-sm">
              Quedarían {formatMoney(excess - value, currency)} sin cubrir.
            </Text>
          ) : null}
          {error ? <Text className="text-expense text-sm">{error}</Text> : null}

          <Button
            label={`Mover ${formatMoney(value, currency)}`}
            onPress={submit}
            loading={cover.isPending}
            disabled={value <= 0 || tooMuch}
          />
        </FormScroll>
      )}
    </Screen>
  );
}
