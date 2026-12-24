import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useBudgetReport, useSavingsPlan } from '@/api/queries';
import type { BudgetGroup, BudgetRow, ISODate } from '@/api/types';
import { BudgetProgressRow } from '@/components/BudgetProgressRow';
import { PeriodSwitcher } from '@/components/PeriodSwitcher';
import { SavingsGoalsCard } from '@/components/SavingsGoalsCard';
import { SectionHeader } from '@/components/SectionHeader';
import { BudgetMeter } from '@/components/ui/BudgetMeter';
import { Card } from '@/components/ui/Card';
import { Money } from '@/components/ui/Money';
import { usePullRefresh } from '@/components/ui/PullRefresh';
import { Icon } from '@/components/ui/Icon';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import {
  budgetLimit,
  coverSources,
  periodPace,
  remainingTone,
  sortByUrgency,
  sortGroups,
  type PeriodPace,
} from '@/lib/budgetState';
import { todayISO } from '@/lib/date';
import { plansToShow } from '@/lib/goalPlan';
import { periodStart } from '@/lib/periods';
import { toNumber } from '@/lib/money';
import { useDesktopContentWidth } from '@/lib/responsive';
import { useUIStore } from '@/store/ui';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

const DESKTOP_MAX_WIDTH = 900;

export default function BudgetScreen() {
  const colors = useColors();
  // Ancho responsivo, no un booleano desktop/mobile: a un ancho de escritorio
  // "justo" (~900-1000px) todavía no sobra espacio de verdad para 2 columnas
  // -- `useDesktopContentWidth` ya lo deja en 560 (como mobile) en ese caso,
  // sin invadir el margen donde vive `SideNav` (hallazgo real al implementar
  // esto: un ancho fijo más grande hacía que el sidebar quedara ENCIMA de
  // las cards, no al costado -- ver el propio docstring de `SideNav`).
  const contentWidth = useDesktopContentWidth(DESKTOP_MAX_WIDTH);
  const showGrid = contentWidth > 560;
  const activeWorkspace = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));
  const currency = activeWorkspace?.base_currency ?? 'USD';
  const budgetPeriod = activeWorkspace?.budget_period ?? 'monthly';
  const weekStart = activeWorkspace?.week_start_day ?? 0;
  const hideAmounts = useUIStore((s) => s.hideAmounts);

  // `override`: el período al que el usuario navegó a mano con el switcher.
  // `null` mientras tanto -- así, si `budgetPeriod` todavía no cargó del
  // workspace (llega async) y cambia de 'monthly' (el default local) a lo
  // que sea real, `start` lo sigue en vez de quedar congelado en un límite
  // de período que ya no corresponde.
  const [override, setOverride] = useState<ISODate | null>(null);
  const start = override ?? periodStart(todayISO(), budgetPeriod, weekStart);
  const budget = useBudgetReport(start);

  // El ahorro va en su propia tarjeta: ahí el monto es una meta, no un límite.
  const spendingGroups = sortGroups((budget.data?.groups ?? []).filter((g) => !g.is_savings));
  const savingsRows = (budget.data?.rows ?? []).filter((r) => r.is_savings);
  // El plan de las metas es del mes en curso: en otro período no aplica.
  const plansQ = useSavingsPlan();
  const isCurrent = start === periodStart(todayISO(), budgetPeriod, weekStart);
  const plans = isCurrent ? plansToShow(plansQ.data) : [];
  const totals = budget.data?.totals;
  // Con lo acumulado: es lo que de verdad se puede gastar.
  const provision = toNumber(totals?.provision);
  const budgeted = toNumber(totals?.budgeted) + provision;
  const offBudget = toNumber(budget.data?.off_budget);
  const pace = budget.data
    ? periodPace(budget.data.period_start, budget.data.period_end, todayISO())
    : null;
  const spent = toNumber(totals?.spent);
  const remaining = toNumber(totals?.remaining);
  const over = remaining < 0;

  const openEditor = () => router.push(`/budget-edit?period_start=${start}`);

  const refresh = usePullRefresh(budget.isFetching && !budget.isLoading, () => {
    budget.refetch();
    plansQ.refetch();
  });

  return (
    <View className="flex-1 bg-bg">
      <SectionHeader
        title="Presupuesto"
        hideToggle
        maxWidth={contentWidth}
        right={
          <Pressable
            onPress={openEditor}
            className="rounded-full bg-surface-2 px-3 py-1.5 active:opacity-70"
            accessibilityRole="button"
          >
            <Text className="text-text text-sm font-semibold">Ajustar</Text>
          </Pressable>
        }
        subtitle={
          <View className="gap-1">
            {/* Cifra protagonista de esta pantalla (Archivo Black, vía
                `hero`) -- ya no se repite dentro del medidor de abajo: el
                medidor no es un anillo con un centro que pedía duplicarla,
                así que este número no compite con nada. Verde si queda
                margen, rojo si se pasó -- y además una etiqueta con ícono,
                para que el estado no dependa sólo del color. */}
            <View className="flex-row items-center gap-2">
              <View
                testID="budget-status-pill"
                className={`flex-row items-center gap-1 rounded-full px-2 py-0.5 ${
                  over ? 'bg-expense/15' : 'bg-income/15'
                }`}
              >
                <Icon
                  name={over ? 'alert' : 'check'}
                  size={11}
                  color={over ? colors.expense : colors.income}
                />
                <Text
                  className={`text-[11px] uppercase tracking-wide ${over ? 'text-expense' : 'text-income'}`}
                  style={{ fontFamily: fonts.bold }}
                >
                  {over ? 'Te pasaste' : 'Disponible'}
                </Text>
              </View>
            </View>
            <Money
              hero
              animate
              value={Math.abs(remaining)}
              currency={currency}
              masked={hideAmounts}
              tone={remainingTone(remaining)}
              className="text-[34px] leading-[38px]"
            />
            <Text className="text-text-muted text-sm">
              {over ? 'por encima de' : 'de'}{' '}
              <Money animate value={budgeted} currency={currency} masked={hideAmounts} tone="muted" /> presupuestados
            </Text>
          </View>
        }
      />

      <ScrollView
        contentContainerClassName="px-4 pb-36 pt-4 self-center w-full gap-4"
        contentContainerStyle={{ maxWidth: contentWidth }}
        refreshControl={refresh}
      >
        <PeriodSwitcher value={start} period={budgetPeriod} weekStart={weekStart} onChange={setOverride} />

        {budget.isLoading ? (
          <LoadingState />
        ) : budget.isLoadingError || !budget.data ? (
          <ErrorState error={budget.error} onRetry={budget.refetch} />
        ) : budget.data.rows.length === 0 && plans.length === 0 ? (
          <EmptyState
            title="Sin presupuesto este período"
            hint="Tocá «Ajustar» arriba para fijar un monto por grupo."
          />
        ) : (
          <>
            {spendingGroups.length > 0 ? (
              <>
                <View className="pb-1 pt-3">
                  <BudgetMeter spent={spent} budgeted={budgeted} currency={currency} size="lg" showTicks pace={pace?.ratio} />
                  {pace && budgeted > 0 ? (
                    <PaceNote pace={pace} spent={spent} budgeted={budgeted} currency={currency} />
                  ) : null}
                </View>

                <Card title="Total del período">
                  <View className="flex-row justify-between">
                    <Labeled label="Presupuestado">
                      <Money animate value={budgeted} currency={currency} />
                    </Labeled>
                    <Labeled label="Gastado">
                      <Money animate value={spent} currency={currency} tone="expense" />
                    </Labeled>
                    <Labeled label="Disponible">
                      <Money animate value={remaining} currency={currency} signed tone={remainingTone(remaining)} />
                    </Labeled>
                  </View>
                  {provision > 0 ? (
                    <Text className="text-text-muted mt-3 text-xs">
                      Incluye <Money value={provision} currency={currency} tone="muted" className="text-xs" /> que
                      te sobraron de períodos anteriores.
                    </Text>
                  ) : null}
                  {offBudget > 0 ? (
                    <Text className="text-text-muted mt-3 text-xs">
                      Aparte gastaste <Money value={offBudget} currency={currency} tone="muted" className="text-xs" /> fuera
                      del presupuesto.
                    </Text>
                  ) : null}
                </Card>
              </>
            ) : null}

            {savingsRows.length + plans.length > 0 ? (
              <SavingsGoalsCard
                rows={savingsRows}
                plans={plans}
                currency={currency}
                from={budget.data.period_start}
                to={budget.data.period_end}
              />
            ) : null}

            {/* Grupos en 2 columnas en desktop -- son cards independientes
                entre sí (a diferencia de Carteras, sin jerarquía padre/hijo
                que romper al partirlos en columnas), así que envolverlos en
                una grilla es seguro. */}
            <View className={showGrid ? 'flex-row flex-wrap gap-4' : 'gap-4'}>
              {spendingGroups.map((g) => (
                <View key={g.group ?? g.group_name} className={showGrid ? 'w-[calc(50%-8px)]' : 'w-full'}>
                  <GroupCard
                    group={g}
                    currency={currency}
                    from={budget.data!.period_start}
                    to={budget.data!.period_end}
                    pace={pace?.ratio}
                    allRows={budget.data!.rows}
                  />
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Traduce la marca de «hoy» de la barra: cuánto sería lo parejo a esta altura. */
function PaceNote({
  pace,
  spent,
  budgeted,
  currency,
}: {
  pace: PeriodPace;
  spent: number;
  budgeted: number;
  currency: string;
}) {
  const even = budgeted * pace.ratio;
  // Con 5% de aire: una diferencia chica no es ir rápido.
  const ahead = spent > even * 1.05;
  return (
    <Text className="text-text-muted mt-2 text-xs">
      Hoy es el día {pace.day} de {pace.days}: gastando parejo irías por{' '}
      <Money value={even} currency={currency} tone="muted" className="text-xs" />.{' '}
      {ahead ? 'Vas más rápido que eso.' : 'Vas bien.'}
    </Text>
  );
}

function GroupCard({
  group,
  currency,
  from,
  to,
  pace,
  allRows,
}: {
  group: BudgetGroup;
  currency: string;
  from: ISODate;
  to: ISODate;
  pace?: number;
  allRows: BudgetRow[];
}) {
  const [showIdle, setShowIdle] = useState(false);
  const spent = toNumber(group.spent);
  const budgeted = budgetLimit(group);
  // Lo que no tuvo gastos no pide atención: plegado, salvo que sea todo el grupo.
  const active = sortByUrgency(group.rows.filter((r) => toNumber(r.spent) !== 0));
  const idle = group.rows.filter((r) => toNumber(r.spent) === 0);
  const visible = active.length === 0 || showIdle ? [...active, ...idle] : active;
  const remaining = toNumber(group.remaining);
  // Antes entraba con un fundido escalonado (`Card animated index={i}`) --
  // Presupuesto es una pestaña, se revisita todo el tiempo, así que el goteo
  // se repetía en cada visita en vez de verse una sola vez.
  const colors = useColors();
  const noBudget = budgeted <= 0 && spent > 0;
  const over = remaining < 0 && !noBudget;
  return (
    <Card title={group.group_name}>
      <View className="mb-3 gap-1">
        <Text className="text-text-muted text-xs">
          <Money value={spent} currency={currency} tone="muted" />
          <Text> / </Text>
          <Money value={budgeted} currency={currency} tone="muted" />
        </Text>
        {/* Rojo + ícono si el grupo se pasó, verde si queda margen: el
            estado se lee en el texto ("Te pasaste"/"Disponible"), no sólo
            en el color del número. */}
        {noBudget ? (
          <Text className="text-text-muted text-xs" testID="group-remaining">
            Sin presupuesto
          </Text>
        ) : (
        <View className="flex-row items-center gap-1" testID="group-remaining">
          <Icon
            name={over ? 'alert' : 'check'}
            size={12}
            color={over ? colors.expense : colors.income}
          />
          <Text
            className={`text-xs ${over ? 'text-expense' : 'text-income'}`}
            style={{ fontFamily: fonts.semibold }}
          >
            {over ? 'Te pasaste ' : 'Disponible '}
            <Money
              value={Math.abs(remaining)}
              currency={currency}
              tone={remainingTone(remaining)}
              className="text-xs"
            />
          </Text>
        </View>
        )}
      </View>
      {visible.map((row, i) => (
        <View key={row.category}>
          {i > 0 ? <View className="h-px bg-border/30" /> : null}
          <BudgetProgressRow
            row={row}
            currency={currency}
            from={from}
            to={to}
            pace={pace}
            canCover={coverSources(allRows, row.category).length > 0}
          />
        </View>
      ))}
      {active.length > 0 && idle.length > 0 ? (
        <Pressable
          onPress={() => setShowIdle((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showIdle }}
          className="min-h-[44px] flex-row items-center justify-between border-t border-border/30 active:opacity-60"
        >
          <Text className="text-text-muted text-xs">
            {showIdle ? 'Ocultar las que no tienen gastos' : `${idle.length} sin gastos`}
          </Text>
          <Icon name={showIdle ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </Card>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="gap-1">
      <Text className="text-text-muted text-[11px] uppercase tracking-wide">{label}</Text>
      {children}
    </View>
  );
}
