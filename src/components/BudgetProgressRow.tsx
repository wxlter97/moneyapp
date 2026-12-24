import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import type { BudgetRow, ISODate } from '@/api/types';
import { BudgetMeter } from '@/components/ui/BudgetMeter';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { budgetLimit, budgetState } from '@/lib/budgetState';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

interface BudgetProgressRowProps {
  row: BudgetRow;
  currency?: string;
  /** Rango del período del reporte (`period_start`/`period_end`): si se
   * pasan, tocar la fila lleva a los movimientos de esa categoría en ese
   * rango (con opción de ver todo el histórico). */
  from?: ISODate;
  to?: ISODate;
  /** Cuánto del período ya pasó (ver `BudgetMeter`). */
  pace?: number;
  /** Hay de dónde sacar para cubrir un exceso. */
  canCover?: boolean;
}

export function BudgetProgressRow({
  row,
  currency = 'USD',
  from,
  to,
  pace,
  canCover = false,
}: BudgetProgressRowProps) {
  const colors = useColors();
  const spent = toNumber(row.spent);
  const provision = toNumber(row.provision);
  const limit = budgetLimit(row);
  const { state, noBudget, complete } = budgetState(spent, limit);
  const over = state === 'over';
  const tone = over ? 'expense' : state === 'warning' ? 'warning' : 'default';

  const content = (
    <View className="gap-1.5 pt-3">
      {/* `flex-wrap`, sin `numberOfLines`: un nombre de categoría largo se
          envuelve a una segunda línea en vez de recortarse. Sin `flex-1`: con base
          0 los montos no bajaban de línea y el nombre se partía a media palabra. */}
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <Text className="text-text max-w-full shrink grow text-sm" style={{ fontFamily: fonts.semibold }}>
          {row.category_name ?? 'Sin categoría'}
        </Text>
        <View className="flex-row items-center gap-1">
          {/* El color nunca es la única señal (WCAG 1.4.1): también el ícono y el texto. */}
          {state !== 'ok' ? (
            <View testID="budget-row-alert">
              <Icon name="alert" size={12} color={over ? colors.expense : colors.warning} />
            </View>
          ) : complete ? (
            <Icon name="check" size={12} color={colors.income} />
          ) : null}
          {noBudget ? (
            <Text className="text-text-muted text-xs">Sin presupuesto</Text>
          ) : complete ? (
            <Text className="text-income text-xs" style={{ fontFamily: fonts.semibold }}>
              Completo
            </Text>
          ) : (
            <Text
              className={`text-xs ${over ? 'text-expense' : state === 'warning' ? 'text-warning' : 'text-text'}`}
              style={{ fontFamily: fonts.semibold }}
            >
              {over ? 'Te pasaste ' : 'Quedan '}
              <Money value={Math.abs(limit - spent)} currency={currency} tone={tone} className="text-xs" />
            </Text>
          )}
        </View>
      </View>

      {noBudget ? null : (
        <BudgetMeter spent={spent} budgeted={limit} currency={currency} size="sm" pace={pace} />
      )}

      <Text className="text-text-muted text-[11px]">
        {noBudget ? 'Gastaste ' : null}
        <Money value={spent} currency={currency} tone="muted" className="text-[11px]" />
        {noBudget ? null : (
          <>
            {' de '}
            <Money value={limit} currency={currency} tone="muted" className="text-[11px]" />
          </>
        )}
        {provision > 0 ? (
          <>
            {' · incluye '}
            <Money value={provision} currency={currency} tone="muted" className="text-[11px]" /> acumulados
          </>
        ) : null}
      </Text>
    </View>
  );

  if (!from || !to) return <View className="pb-3">{content}</View>;

  const action =
    over && canCover
      ? { label: 'Cubrir', href: `/budget-cover?category=${row.category}&period_start=${from}` as const }
      : noBudget
        ? { label: 'Ponerle presupuesto', href: `/budget-edit?period_start=${from}` as const }
        : null;

  return (
    <View className="pb-3">
      <Pressable
        onPress={() => {
          haptics.tap();
          router.push(`/category-transactions?category=${row.category}&from=${from}&to=${to}`);
        }}
        accessibilityRole="button"
        className="active:opacity-60"
      >
        {content}
      </Pressable>
      {/* Hermano de la fila, no adentro: un botón dentro de otro no anda bien en web. */}
      {action ? (
        <Pressable
          onPress={() => {
            haptics.tap();
            router.push(action.href);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${action.label}: ${row.category_name ?? 'Sin categoría'}`}
          hitSlop={6}
          className="mt-2 min-h-[32px] justify-center self-start rounded-full bg-surface-2 px-3 active:opacity-60"
        >
          <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
