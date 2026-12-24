import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { useReconcile, useWallet, useWallets } from '@/api/queries';
import type { ReconcileCandidate, ReconcileReason, Reconciliation, Wallet } from '@/api/types';
import { AmountInput } from '@/components/ui/AmountInput';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormScroll } from '@/components/ui/FormScroll';
import { Icon } from '@/components/ui/Icon';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { formatShortDate, todayISO } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { formatMoney, toNumber } from '@/lib/money';
import { newTransactionHref, transferToHref } from '@/lib/prefill';
import { useOutboxStore } from '@/store/outbox';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

const REASONS: Record<ReconcileReason, { title: string; hint: string }> = {
  pending_import: {
    title: 'Por revisar',
    hint: 'Están en Importaciones y no cuentan hasta que los confirmes.',
  },
  extra: { title: '¿Está de más?', hint: 'Sin este movimiento, cuadra. Puede estar repetido.' },
  reversed: { title: '¿Está al revés?', hint: 'Si cambiás gasto por ingreso (o al revés), cuadra.' },
  other_wallet: { title: '¿Es de esta cartera?', hint: 'Quedó en otra. Si lo pasás a esta, cuadra.' },
};

/**
 * Cuadrar una cartera: se escribe lo que dice el banco y se ve cuánto falta o sobra, qué
 * movimientos lo pueden explicar y, si ninguno, cómo registrar la diferencia. No cambia
 * nada por su cuenta. Ver `apps/accounts/reconcile.py` en el backend.
 */
export default function WalletReconcileScreen() {
  const { wallet: walletId } = useLocalSearchParams<{ wallet: string }>();
  const walletQ = useWallet(walletId);
  const wallet = walletQ.data;

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Cuadrar saldo" />
      {wallet ? (
        <Reconcile wallet={wallet} />
      ) : walletQ.isLoadingError ? (
        <ErrorState error={walletQ.error} onRetry={walletQ.refetch} />
      ) : (
        <LoadingState />
      )}
    </Screen>
  );
}

function Reconcile({ wallet }: { wallet: Wallet }) {
  const isDebt = wallet.kind === 'credit' || wallet.purpose === 'debt';
  const [amount, setAmount] = useState('');
  const [side, setSide] = useState<'have' | 'owe'>(isDebt ? 'owe' : 'have');
  const [balance, setBalance] = useState('');
  // Una consulta por pausa al tipear, no una por dígito.
  useEffect(() => {
    const t = setTimeout(() => {
      const value = toNumber(amount);
      setBalance(amount === '' ? '' : (side === 'owe' && value > 0 ? -value : value).toFixed(2));
    }, 400);
    return () => clearTimeout(t);
  }, [amount, side]);

  const q = useReconcile(wallet.id, balance);
  const unsent = useOutboxStore((s) =>
    s.items.some((i) => i.input.wallet === wallet.id || i.input.to_wallet === wallet.id),
  );

  return (
    <FormScroll contentContainerClassName="gap-4 py-2">
      <Text className="text-text-muted text-sm leading-5">
        {isDebt
          ? `Mirá cuánto debés hoy en ${wallet.name} y escribilo acá. Te decimos si coincide con lo registrado.`
          : `Mirá cuánto tenés hoy en ${wallet.name} y escribilo acá. Te decimos si coincide con lo registrado.`}
      </Text>
      <Segmented
        value={side}
        onChange={setSide}
        options={
          isDebt
            ? [
                { value: 'owe', label: 'Debo' },
                { value: 'have', label: 'Tengo a favor' },
              ]
            : [
                { value: 'have', label: 'Tengo' },
                { value: 'owe', label: 'En negativo' },
              ]
        }
      />
      <AmountInput
        label={isDebt ? 'Según el banco' : 'Saldo real'}
        value={amount}
        onChangeText={setAmount}
        currency={wallet.currency}
        autoFocus
      />
      {unsent ? (
        <Text className="text-warning text-xs leading-4">
          Hay movimientos de esta cartera sin enviar: todavía no entran en esta cuenta.
        </Text>
      ) : null}
      {balance === '' ? null : q.isLoadingError ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : q.data ? (
        <Result data={q.data} wallet={wallet} isDebt={isDebt} real={balance} />
      ) : (
        <LoadingState />
      )}
    </FormScroll>
  );
}

function Result({
  data,
  wallet,
  isDebt,
  real,
}: {
  data: Reconciliation;
  wallet: Wallet;
  isDebt: boolean;
  real: string;
}) {
  const walletsQ = useWallets();
  const difference = toNumber(data.difference);
  if (difference === 0) {
    return (
      <View className="gap-1 rounded-2xl bg-income/10 px-4 py-3">
        <Text className="text-text text-lg" style={{ fontFamily: fonts.bold }}>
          Cuadra
        </Text>
        <Text className="text-text-muted text-sm">Lo registrado coincide con el banco.</Text>
      </View>
    );
  }

  const missing = difference < 0;
  const abs = Math.abs(difference);
  const text = formatMoney(abs, wallet.currency);
  const notDue = toNumber(data.installments_not_due);
  const reasons = (Object.keys(REASONS) as ReconcileReason[])
    .map((reason) => ({ reason, rows: data.candidates.filter((c) => c.reason === reason) }))
    .filter((g) => g.rows.length > 0);
  // Que una deuda baje suele ser un pago que faltó anotar, no un ingreso.
  const missingPayment = isDebt && !missing;

  function adjust() {
    haptics.tap();
    router.push(
      missingPayment
        ? transferToHref(walletsQ.data ?? [], wallet.id, {
            amount: abs.toFixed(2),
            note: 'Pago sin registrar',
            date: todayISO(),
          })
        : newTransactionHref({
            prefillType: missing ? 'expense' : 'income',
            prefillWallet: wallet.id,
            prefillAmount: abs.toFixed(2),
            prefillDate: todayISO(),
            prefillNote: 'Ajuste de saldo',
          }),
    );
  }

  return (
    <View className="gap-4">
      <View className="gap-1 rounded-2xl bg-warning/10 px-4 py-3">
        <Text className="text-text text-lg" style={{ fontFamily: fonts.bold }}>
          {isDebt
            ? `Debés ${text} ${missing ? 'más' : 'menos'} de lo registrado`
            : `Tenés ${text} ${missing ? 'menos' : 'más'} de lo registrado`}
        </Text>
        <Row label="Registrado" value={data.recorded} currency={wallet.currency} />
        <Row label="Banco" value={real} currency={wallet.currency} />
      </View>

      {notDue > 0 ? (
        <Text className="text-text-muted text-xs leading-4">
          Lo registrado incluye {formatMoney(notDue, wallet.currency)} de compras a plazo que todavía no
          vencen. Si tu banco las muestra aparte, sumalas al monto que escribiste.
        </Text>
      ) : null}

      {reasons.map(({ reason, rows }) => (
        <Card key={reason} title={REASONS[reason].title}>
          <Text className="text-text-muted mb-1 text-xs leading-4">{REASONS[reason].hint}</Text>
          {rows.map((c) => (
            <CandidateRow key={c.id} candidate={c} currency={wallet.currency} />
          ))}
        </Card>
      ))}

      <Card title={reasons.length > 0 ? 'Si no es nada de eso' : 'No encontramos qué lo explica'}>
        <Text className="text-text-muted mb-3 text-sm leading-5">
          {missingPayment
            ? 'Puede faltar un pago que hiciste. Revisá los últimos movimientos en el banco, o registralo por la diferencia.'
            : `Puede faltar ${missing ? 'un gasto, una comisión' : 'un ingreso, un reembolso'} o algo que se te pasó. Revisá los últimos movimientos en el banco, o registrá la diferencia en la categoría que más se parezca.`}
        </Text>
        <Button label={missingPayment ? `Registrar un pago de ${text}` : `Registrar ajuste de ${text}`} onPress={adjust} />
      </Card>
    </View>
  );
}

function CandidateRow({ candidate, currency }: { candidate: ReconcileCandidate; currency: string }) {
  const colors = useColors();
  const { reason, id, date } = candidate;
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        router.push((reason === 'pending_import' ? `/import/${id}` : `/transaction/${id}`) as Href);
      }}
      accessibilityRole="button"
      className="flex-row items-center gap-3 py-2 active:opacity-60"
    >
      <View className="flex-1">
        <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
          {candidate.description || 'Sin descripción'}
        </Text>
        <Text className="text-text-muted text-xs" numberOfLines={1}>
          {[date ? formatShortDate(date) : null, reason === 'other_wallet' ? candidate.wallet_name : null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Money value={candidate.amount} currency={currency} className="text-sm font-semibold" />
      <Icon name="chevron-right" size={12} color={colors.textMuted} />
    </Pressable>
  );
}

function Row({ label, value, currency }: { label: string; value: string; currency: string }) {
  return (
    <View className="flex-row items-center justify-between pt-1">
      <Text className="text-text-muted text-sm">{label}</Text>
      <Money value={value} currency={currency} className="text-sm" />
    </View>
  );
}
