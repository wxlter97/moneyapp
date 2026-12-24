import { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';

import {
  useActiveDebtPlan,
  useDebtPlan,
  useFollowDebtPlan,
  useLeaveDebtPlan,
  useRetargetDebtPlan,
} from '@/api/queries';
import { useAssignableWallets, walletOption } from '@/api/queries/lookups';
import type { ActiveDebtPlan, DebtPlan, DebtStrategy as Strategy } from '@/api/types';
import { AmountInput } from '@/components/ui/AmountInput';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateField } from '@/components/ui/DateField';
import { FormScroll } from '@/components/ui/FormScroll';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { PickerRow } from '@/components/ui/PickerRow';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { addMonths, currentYearMonth, formatYearMonth, todayISO } from '@/lib/date';
import { formatDuration, planSavings } from '@/lib/debtPlan';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { notifyError } from '@/lib/notifyError';
import { byBalance, pickSourceWallet } from '@/lib/prefill';
import { toast } from '@/store/snackbar';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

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
  const active = useActiveDebtPlan();
  // Con un plan en marcha se ve cómo va; para cambiarlo se vuelve a armar.
  const [editing, setEditing] = useState(false);
  const following = !editing ? active.data : null;

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Plan de deudas" />
      {q.isLoading || active.isLoading ? (
        <LoadingState />
      ) : q.isLoadingError || !data ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : following ? (
        <FormScroll contentContainerClassName="gap-4 py-2 pb-8">
          <Progress
            plan={following}
            currency={data.base_currency}
            onEdit={() => {
              setExtra(toNumber(following.extra) > 0 ? toNumber(following.extra).toFixed(2) : '');
              setStrategy(following.strategy);
              setEditing(true);
            }}
          />
          {data.debts.length > 0 ? <Debts data={data} /> : null}
        </FormScroll>
      ) : data.debts.length === 0 ? (
        <EmptyState
          title="Sin deudas"
          hint="No debés nada en tus tarjetas ni en carteras de deuda. Las cuotas a plazo que no vencieron no cuentan."
        />
      ) : (
        <FormScroll contentContainerClassName="gap-4 py-2 pb-8">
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
          {data[strategy]?.months != null ? (
            <Follow
              data={data}
              strategy={strategy}
              // Mientras se tipea, el plan en pantalla todavía es el del monto anterior.
              ready={toNumber(extra) === toNumber(data.extra)}
              replacing={editing}
              onDone={() => setEditing(false)}
            />
          ) : null}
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

/** Empezar a seguir el plan y, si quiere, dejar programado el pago extra. */
function Follow({
  data,
  strategy,
  ready,
  replacing,
  onDone,
}: {
  data: DebtPlan;
  strategy: Strategy;
  ready: boolean;
  replacing: boolean;
  onDone: () => void;
}) {
  const colors = useColors();
  const follow = useFollowDebtPlan();
  const { data: assignable } = useAssignableWallets();
  const [schedule, setSchedule] = useState(true);
  const [from, setFrom] = useState<string | null>(null);
  const [date, setDate] = useState(todayISO());
  const [open, setOpen] = useState(false);

  const currency = data.base_currency;
  const extra = toNumber(data.extra);
  const first = data[strategy]?.order[0];
  const target = assignable.find((w) => w.id === targetOf(data, strategy));
  const sources = byBalance(
    assignable.filter((w) => w.currency === currency && w.kind !== 'credit' && w.purpose === 'spending'),
  );
  const source = from ?? (target ? pickSourceWallet(sources, target.id)?.id : undefined) ?? null;
  const canSchedule = extra > 0 && target?.currency === currency && sources.length > 0;
  const scheduling = canSchedule && schedule;

  async function submit() {
    try {
      await follow.mutateAsync({
        strategy,
        extra: data.extra,
        ...(scheduling && source ? { from_wallet: source, first_payment: date } : {}),
      });
      haptics.success();
      toast('Listo: te voy a ir diciendo cómo vas.');
      onDone();
    } catch (err) {
      notifyError(err, 'No se pudo guardar el plan.');
    }
  }

  return (
    <Card title={replacing ? 'Cambiar tu plan' : 'Seguir este plan'}>
      <View className="gap-3">
        <Text className="text-text-muted text-sm">
          Cada mes comparo lo que debés con lo que deberías deber, y te digo si vas bien.
          {replacing ? ' Se empieza a medir de nuevo desde hoy.' : ''}
        </Text>
        {canSchedule ? (
          <View className="flex-row items-center gap-3">
            <Text className="text-text flex-1 text-sm">
              Anotar cada mes el pago extra de <Money value={extra} currency={currency} />
              {target ? `, a ${target.name}` : first ? `, a ${first.name}` : ''}
            </Text>
            <Switch
              value={schedule}
              onValueChange={(v) => {
                haptics.selection();
                setSchedule(v);
              }}
              accessibilityLabel="Anotar cada mes el pago extra"
              trackColor={{ true: colors.primary, false: colors.surface2 }}
              thumbColor="#FFFFFF"
              // iOS lo pega arriba de la fila si no se le dice.
              style={{ alignSelf: 'center' }}
            />
          </View>
        ) : null}
        {scheduling ? (
          <>
            <PickerRow
              label="Sale de"
              options={sources.map((w) => walletOption(w))}
              value={source}
              onChange={(v) => {
                setFrom(v);
                setOpen(false);
              }}
              open={open}
              onToggle={() => setOpen((v) => !v)}
            />
            <DateField label="Primer pago" value={date} onChange={setDate} minToday />
            <Text className="text-text-muted text-xs">
              Queda en Recurrentes. La app sólo lo anota: el pago en tu banco lo hacés vos.
            </Text>
          </>
        ) : null}
        <Button
          label={replacing ? 'Cambiar plan' : 'Seguir este plan'}
          onPress={submit}
          loading={follow.isPending}
          disabled={!ready || (scheduling && !source)}
        />
        {replacing ? <Button variant="ghost" label="Cancelar" onPress={onDone} /> : null}
      </View>
    </Card>
  );
}

/** La primera deuda a la que va lo extra (la que elige el servidor con esa estrategia). */
function targetOf(data: DebtPlan, strategy: Strategy): string | undefined {
  const rate = (d: DebtPlan['debts'][number]) => toNumber(d.interest_rate);
  const sorted = [...data.debts].sort((a, b) =>
    strategy === 'avalanche'
      ? rate(b) - rate(a) || toNumber(a.balance) - toNumber(b.balance)
      : toNumber(a.balance) - toNumber(b.balance) || rate(b) - rate(a),
  );
  return sorted[0]?.wallet;
}

function Progress({
  plan,
  currency,
  onEdit,
}: {
  plan: ActiveDebtPlan;
  currency: string;
  onEdit: () => void;
}) {
  const leave = useLeaveDebtPlan();
  const retarget = useRetargetDebtPlan();
  const [confirming, setConfirming] = useState(false);
  const total = toNumber(plan.starting_total);
  const paid = Math.max(0, total - toNumber(plan.actual_total));
  const [year, month] = plan.ends_on.split('-').map(Number);
  const amount = <Money value={plan.difference} currency={currency} />;

  function run(action: typeof leave, done: string) {
    action.mutate(undefined, {
      onSuccess: () => {
        haptics.success();
        setConfirming(false);
        toast(done);
      },
      onError: (err) => notifyError(err, 'No se pudo guardar.'),
    });
  }

  if (plan.status === 'done') {
    return (
      <Card title="Terminaste">
        <Text className="text-text mb-3 text-sm">
          Pagaste todas las deudas de tu plan: <Money value={total} currency={currency} tone="income" />.
          {plan.recurring ? ' Cerralo para quitar el pago extra programado.' : ''}
        </Text>
        <Button label="Cerrar el plan" loading={leave.isPending} onPress={() => run(leave, 'Plan cerrado.')} />
      </Card>
    );
  }

  return (
    <Card title="Cómo vas">
      <View className="gap-3">
        <Text
          className={`text-lg ${plan.status === 'behind' ? 'text-warning' : 'text-income'}`}
          style={{ fontFamily: fonts.bold }}
        >
          {plan.status === 'behind' ? 'Vas atrasado' : plan.status === 'ahead' ? 'Vas adelantado' : 'Vas al día'}
        </Text>
        <Text className="text-text-muted text-sm">
          {plan.status === 'behind' ? (
            <>
              Debés {amount} más de lo que preveía el plan. Puede ser un pago que faltó o compras nuevas con la
              tarjeta.
            </>
          ) : plan.status === 'ahead' ? (
            <>Ya debés {amount} menos de lo que preveía el plan para este mes.</>
          ) : (
            'Debés lo que preveía el plan, o un poco menos.'
          )}
        </Text>
        <ProgressBar progress={total > 0 ? Math.min(1, paid / total) : 0} tone="income" />
        <Text className="text-text-muted text-xs">
          Pagaste <Money value={paid} currency={currency} tone="muted" className="text-xs" /> de{' '}
          <Money value={total} currency={currency} tone="muted" className="text-xs" />. Terminás en{' '}
          {formatYearMonth({ year, month }).toLowerCase()}.
        </Text>

        {plan.needs_retarget && plan.target ? (
          <View className="gap-2 rounded-2xl bg-surface-2 p-3">
            <Text className="text-text text-sm">
              Terminaste una deuda. Ahora lo extra va a {plan.target.name}.
            </Text>
            <Button
              label={`Pasar el pago a ${plan.target.name}`}
              loading={retarget.isPending}
              onPress={() => run(retarget, 'Pago extra actualizado.')}
            />
          </View>
        ) : plan.target && toNumber(plan.extra) > 0 ? (
          <Text className="text-text-muted text-xs">
            {plan.recurring ? 'Programado: ' : 'Pagá '}
            <Money value={plan.extra} currency={currency} tone="muted" className="text-xs" /> extra al mes a{' '}
            {plan.target.name}
            {plan.recurring ? '.' : ', además de los mínimos.'}
          </Text>
        ) : null}

        {confirming ? (
          <View className="gap-2 rounded-2xl bg-expense/10 p-3">
            <Text className="text-text text-sm">
              ¿Dejar el plan?{plan.recurring ? ' Se quita el pago extra programado.' : ''} Lo que ya pagaste
              queda igual.
            </Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button label="Cancelar" variant="ghost" onPress={() => setConfirming(false)} />
              </View>
              <View className="flex-1">
                <Button label="Dejarlo" loading={leave.isPending} onPress={() => run(leave, 'Dejaste el plan.')} />
              </View>
            </View>
          </View>
        ) : (
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button label="Cambiar" variant="ghost" onPress={onEdit} />
            </View>
            <View className="flex-1">
              <Button label="Dejar" variant="ghost" onPress={() => setConfirming(true)} />
            </View>
          </View>
        )}
      </View>
    </Card>
  );
}
