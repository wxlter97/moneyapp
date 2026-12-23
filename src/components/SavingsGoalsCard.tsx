import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { useAssignableWallets } from '@/api/queries/lookups';
import type { BudgetRow, ISODate, SavingsPlan } from '@/api/types';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { todayISO } from '@/lib/date';
import { goalMonth } from '@/lib/goalPlan';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/**
 * Metas de ahorro del período: las categorías de ahorro con presupuesto (`rows`) y lo
 * que toca apartar este mes para cada cartera con meta (`plans`). Es el presupuesto al revés: el monto es lo que se
 * quiere apartar, así que llegar o pasarse es lo bueno y nunca se ve en rojo.
 */
export function SavingsGoalsCard({
  rows,
  plans = [],
  currency,
  from,
  to,
}: {
  rows: BudgetRow[];
  plans?: SavingsPlan[];
  currency: string;
  from: ISODate;
  to: ISODate;
}) {
  const both = rows.length > 0 && plans.length > 0;
  return (
    <Card title="Ahorro">
      {/* Una categoría y una cartera se pueden llamar igual («Ahorro»). */}
      {both ? <GroupLabel text="Por categoría" /> : null}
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
      {both ? <GroupLabel text="Por cartera" /> : null}
      {plans.map((plan, i) => (
        <View key={plan.wallet}>
          {i > 0 ? <View className="h-px bg-border/30" /> : null}
          <PlanRow plan={plan} />
        </View>
      ))}
    </Card>
  );
}

function GroupLabel({ text }: { text: string }) {
  return (
    <Text className="text-text-muted pt-2 text-[11px] uppercase tracking-wide">{text}</Text>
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

function PlanRow({ plan }: { plan: SavingsPlan }) {
  const colors = useColors();
  const { data: wallets } = useAssignableWallets();
  const monthly = toNumber(plan.monthly);
  const saved = toNumber(plan.contributed);
  const pending = toNumber(plan.pending);
  // De dónde sale: la predeterminada, o la primera de gasto en la misma moneda.
  const sources = wallets.filter(
    (w) => w.purpose === 'spending' && w.kind !== 'credit' && w.currency === plan.currency,
  );
  const source = sources.find((w) => w.is_default) ?? sources[0];

  const openWallet = () => {
    haptics.tap();
    router.push(`/wallet/${plan.wallet}`);
  };
  const setAside = () => {
    haptics.tap();
    router.push({
      pathname: '/transaction/new',
      params: {
        prefillType: 'transfer',
        prefillWallet: source.id,
        prefillToWallet: plan.wallet,
        prefillAmount: pending.toFixed(2),
        prefillDate: todayISO(),
      },
    });
  };

  if (plan.status !== 'active') {
    return (
      <Pressable onPress={openWallet} accessibilityRole="button" className="gap-1 py-3 active:opacity-60">
        <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
          {plan.name}
        </Text>
        <Text className="text-text-muted text-xs">
          {plan.status === 'overdue'
            ? 'La fecha de esta meta ya pasó. Tocá para elegir otra.'
            : 'Ponele una fecha y te digo cuánto apartar al mes.'}
        </Text>
      </Pressable>
    );
  }

  const done = pending < 0.005;
  return (
    <View className="gap-1.5 py-3">
      <Pressable onPress={openWallet} accessibilityRole="button" className="gap-1.5 active:opacity-60">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <Text className="text-text min-w-0 flex-1 text-sm" style={{ fontFamily: fonts.semibold }}>
            {plan.name}
          </Text>
          <Text className="text-text-muted text-xs">
            <Money value={saved} currency={plan.currency} tone={saved > 0 ? 'income' : 'muted'} />
            {' / '}
            <Money value={monthly} currency={plan.currency} tone="muted" /> este mes
          </Text>
        </View>
        <ProgressBar progress={monthly > 0 ? Math.max(0, saved) / monthly : 1} tone="income" />
      </Pressable>
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-1">
          {done ? <Icon name="check" size={12} color={colors.income} /> : null}
          <Text className={`text-xs ${done ? 'text-income' : 'text-text-muted'}`}>
            {done ? (
              'Listo por este mes'
            ) : (
              <>
                Te faltan <Money value={pending} currency={plan.currency} tone="muted" className="text-xs" />
              </>
            )}
            {!done && plan.basis === 'date' && plan.goal_date ? ` para llegar en ${goalMonth(plan.goal_date)}` : ''}
          </Text>
        </View>
        {!done && source ? (
          <Pressable
            onPress={setAside}
            accessibilityRole="button"
            accessibilityLabel={`Apartar para ${plan.name}`}
            hitSlop={10}
            className="active:opacity-60"
          >
            <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
              Apartar
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
