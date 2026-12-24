import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { useApplySplit, useSplitIncome } from '@/api/queries';
import { useAssignableWallets, walletOption } from '@/api/queries/lookups';
import type { SplitIncome } from '@/api/types';
import { AmountInput } from '@/components/ui/AmountInput';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormScroll } from '@/components/ui/FormScroll';
import { Icon } from '@/components/ui/Icon';
import { dismissModal, ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { PickerRow } from '@/components/ui/PickerRow';
import { Screen } from '@/components/ui/Screen';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { formatShortDate } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { formatMoney, toNumber } from '@/lib/money';
import { notifyError } from '@/lib/notifyError';
import { byBalance } from '@/lib/prefill';
import { freeAfter } from '@/lib/splitIncome';
import { toast } from '@/store/snackbar';
import { useUIStore } from '@/store/ui';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Reparte un ingreso: pagos hasta el próximo, deudas y ahorro. El resto queda libre. */
export default function SplitIncomeScreen() {
  const params = useLocalSearchParams<{ amount?: string; wallet?: string; transaction?: string }>();
  const currency = useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.base_currency ?? 'USD',
  );
  const [amount, setAmount] = useState(params.amount ?? '');
  const [debounced, setDebounced] = useState(params.amount ?? '');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(toNumber(amount).toFixed(2)), 350);
    return () => clearTimeout(t);
  }, [amount]);

  const q = useSplitIncome(debounced);

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Repartir un ingreso" />
      <FormScroll contentContainerClassName="gap-4 py-2 pb-8">
        <AmountInput label="¿Cuánto te entró?" value={amount} onChangeText={setAmount} currency={currency} />
        {toNumber(debounced) <= 0 ? (
          <Text className="text-text-muted text-sm">
            Poné el monto y te propongo cuánto guardar para tus pagos, tus deudas y tu ahorro.
          </Text>
        ) : q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError || !q.data ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : (
          // `key`: con otro monto se vuelve a proponer todo.
          <Plan key={debounced} data={q.data} wallet={params.wallet} transaction={params.transaction} />
        )}
      </FormScroll>
    </Screen>
  );
}

function Plan({ data, wallet, transaction }: { data: SplitIncome; wallet?: string; transaction?: string }) {
  const { data: assignable } = useAssignableWallets();
  const apply = useApplySplit();
  const setHandled = useUIStore((s) => s.setSplitHandled);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [from, setFrom] = useState<string | null>(wallet ?? null);
  const [open, setOpen] = useState(false);

  const currency = data.base_currency;
  const sources = byBalance(
    assignable.filter((w) => w.currency === currency && w.purpose === 'spending' && w.kind !== 'credit'),
  );
  const source = sources.find((w) => w.id === from) ?? sources.find((w) => w.is_default) ?? sources[0];
  const parts = data.transfers.map((t) => ({
    ...t,
    value: toNumber(typed[t.wallet] ?? t.amount),
  }));
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const free = freeAfter(toNumber(data.amount), toNumber(data.bills_total), parts.map((p) => p.value));
  const short = parts.some((p) => toNumber(p.amount) < toNumber(p.wanted) - 0.005);

  async function submit() {
    if (!source) return;
    try {
      await apply.mutateAsync({
        from_wallet: source.id,
        transfers: parts
          .filter((p) => p.value > 0)
          .map((p) => ({ to_wallet: p.wallet, amount: p.value.toFixed(2) })),
      });
      if (transaction) setHandled(transaction);
      haptics.success();
      toast(`Apartaste ${formatMoney(total, currency)}.`);
      dismissModal();
    } catch (err) {
      notifyError(err, 'No se pudo repartir. No se registró nada.');
    }
  }

  return (
    <>
      <Bills data={data} />

      <Card title="Qué apartar">
        {parts.length === 0 ? (
          <Text className="text-text-muted text-sm">
            Creá una cartera de ahorro, o seguí un plan de deudas, para apartar una parte acá.
          </Text>
        ) : (
          <View className="gap-3">
            {short ? (
              <Text className="text-warning text-xs">
                No alcanza para todo lo que pedían tus metas: esto es lo que se puede.
              </Text>
            ) : parts.every((p) => toNumber(p.wanted) <= 0) ? (
              <Text className="text-text-muted text-xs">
                Tus metas de este mes ya están cubiertas, o no tienen fecha. Si querés, apartá algo más.
              </Text>
            ) : null}
            {parts.map((p) => (
              <AmountInput
                key={p.wallet}
                label={p.kind === 'debt' ? `${p.name} (pago extra)` : p.name}
                value={typed[p.wallet] ?? p.amount}
                onChangeText={(v) => setTyped((prev) => ({ ...prev, [p.wallet]: v }))}
                currency={currency}
              />
            ))}
          </View>
        )}
      </Card>

      <Card title={free < 0 ? 'No alcanza' : 'Te queda libre'}>
        <Money
          value={Math.abs(free)}
          currency={currency}
          tone={free < 0 ? 'expense' : 'income'}
          className="text-2xl font-bold"
        />
        <Text className="text-text-muted text-sm">
          {free < 0 ? (
            'Es lo que falta para cubrir los pagos y lo que apartás.'
          ) : (
            <>
              Son <Money value={free / data.days} currency={currency} tone="muted" /> por día hasta el{' '}
              {formatShortDate(data.until)}.
            </>
          )}
        </Text>
      </Card>

      {parts.length > 0 ? (
        <View className="gap-3">
          <PickerRow
            label="Sale de"
            options={sources.map((w) => walletOption(w))}
            value={source?.id ?? null}
            onChange={(v) => {
              setFrom(v);
              setOpen(false);
            }}
            open={open}
            onToggle={() => setOpen((v) => !v)}
          />
          <Text className="text-text-muted text-xs">
            Registra las transferencias en la app. Los movimientos en tu banco los hacés vos.
          </Text>
          <Button
            label={total > 0 ? `Apartar ${formatMoney(total, currency)}` : 'Apartar'}
            onPress={submit}
            loading={apply.isPending}
            disabled={!source || total <= 0 || total > toNumber(data.amount) + 0.005}
          />
        </View>
      ) : null}
    </>
  );
}

function Bills({ data }: { data: SplitIncome }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const currency = data.base_currency;
  return (
    <Card title={data.next_income ? 'Para llegar al próximo ingreso' : 'Para los próximos 30 días'}>
      <Pressable
        onPress={() => {
          haptics.tap();
          setOpen((v) => !v);
        }}
        disabled={data.bills.length === 0}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="flex-row items-center justify-between gap-3 active:opacity-60"
      >
        <Text className="text-text flex-1 text-sm" style={{ fontFamily: fonts.semibold }}>
          {data.bills.length === 0
            ? 'Sin pagos programados'
            : `${data.bills.length === 1 ? '1 pago' : `${data.bills.length} pagos`} hasta el ${formatShortDate(data.until)}`}
        </Text>
        <Money value={data.bills_total} currency={currency} className="text-sm" />
        {data.bills.length > 0 ? (
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textMuted} />
        ) : null}
      </Pressable>
      {open ? (
        <View className="mt-3 gap-2 border-t border-border/40 pt-3">
          {data.bills.map((b, i) => (
            <View key={i} className="flex-row flex-wrap items-baseline justify-between gap-x-3">
              <Text className="text-text-muted shrink text-sm">
                {formatShortDate(b.date)} · {b.description}
              </Text>
              <Money value={b.amount} currency={currency} className="text-sm" />
            </View>
          ))}
        </View>
      ) : null}
      <Text className="text-text-muted mt-2 text-xs">
        Esto no se mueve: queda en tu cuenta hasta que toque pagarlo.
      </Text>
    </Card>
  );
}
