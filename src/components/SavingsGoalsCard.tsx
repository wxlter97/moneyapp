import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import type { BudgetRow, ISODate } from '@/api/types';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/**
 * Metas de ahorro del período. Es el presupuesto al revés: el monto es lo que se
 * quiere apartar, así que llegar o pasarse es lo bueno y nunca se ve en rojo.
 */
export function SavingsGoalsCard({
  rows,
  currency,
  from,
  to,
}: {
  rows: BudgetRow[];
  currency: string;
  from: ISODate;
  to: ISODate;
}) {
  return (
    <Card title="Ahorro">
      {rows.map((row, i) => (
        <View key={row.category}>
          {i > 0 ? <View className="h-px bg-border/30" /> : null}
          <Pressable
            onPress={() => {
              haptics.tap();
              router.push(`/category-transactions?category=${row.category}&from=${from}&to=${to}`);
            }}
            accessibilityRole="button"
            className="active:opacity-60"
          >
            <GoalRow row={row} currency={currency} />
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

function GoalRow({ row, currency }: { row: BudgetRow; currency: string }) {
  const colors = useColors();
  const goal = toNumber(row.budgeted);
  const saved = toNumber(row.spent);
  const reached = goal > 0 && saved >= goal;
  const extra = saved - goal;

  return (
    <View className="gap-1.5 py-3">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <Text className="text-text min-w-0 flex-1 text-sm" style={{ fontFamily: fonts.semibold }}>
          {row.category_name ?? 'Ahorro'}
        </Text>
        <Text className="text-text-muted text-xs">
          <Money value={saved} currency={currency} tone={saved > 0 ? 'income' : 'muted'} />
          {goal > 0 ? (
            <>
              {' / '}
              <Money value={goal} currency={currency} tone="muted" />
            </>
          ) : null}
        </Text>
      </View>
      {goal > 0 ? <ProgressBar progress={saved / goal} tone="income" /> : null}
      <View className="flex-row items-center gap-1">
        {reached ? <Icon name="check" size={12} color={colors.income} /> : null}
        <Text className={`text-xs ${reached ? 'text-income' : 'text-text-muted'}`}>
          {goal <= 0 ? (
            'Ahorrado, sin meta este período'
          ) : reached ? (
            <>
              Meta cumplida
              {extra >= 0.005 ? (
                <>
                  , <Money value={extra} currency={currency} tone="income" className="text-xs" /> de más
                </>
              ) : null}
            </>
          ) : (
            <>
              Te faltan <Money value={goal - saved} currency={currency} tone="muted" className="text-xs" />
            </>
          )}
        </Text>
      </View>
    </View>
  );
}
