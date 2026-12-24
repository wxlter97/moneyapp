import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { useEmailImportLog, useModuleDisabled, useUndoEmailImport } from '@/api/queries';
import type { EmailImportLog } from '@/api/types';
import { ProFeatureGate } from '@/components/ProFeatureGate';
import { TransactionForm, type TransactionPrefill } from '@/components/TransactionForm';
import { Button } from '@/components/ui/Button';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Screen } from '@/components/ui/Screen';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { todayISO } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { formatMoney } from '@/lib/money';
import { notifyError } from '@/lib/notifyError';
import { useWorkspaceStore } from '@/store/workspace';

/** Lo que trae el correo, más lo que se sugiere para el comercio. */
function prefillFrom(log: EmailImportLog): TransactionPrefill {
  const transfer = log.suggested_transfer;
  return {
    type: transfer ? 'transfer' : 'expense',
    // En otra moneda, ese número no es el que cobró la tarjeta.
    amount: log.needs_review === 'currency' ? undefined : (log.extracted_amount ?? undefined),
    categoryId: transfer ? transfer.category : log.suggested_category,
    walletId: log.wallet,
    toWalletId: transfer?.to_wallet,
    date: log.extracted_date ?? todayISO(),
    note: log.extracted_merchant || log.raw_email_subject,
  };
}

/** Confirma una candidata de importación con el mismo formulario de registrar un
 * movimiento, ya lleno con lo que trae el correo. */
export default function ConfirmImportScreen() {
  // `workspace` viene del push web: puede ser de otro presupuesto que el abierto.
  const { id, workspace } = useLocalSearchParams<{ id: string; workspace?: string }>();
  const switching = useWorkspaceStore(
    (s) => !!workspace && workspace !== s.activeId && s.workspaces.some((w) => w.id === workspace),
  );
  const setActiveId = useWorkspaceStore((s) => s.setActiveId);
  useEffect(() => {
    if (switching && workspace) setActiveId(workspace);
  }, [switching, workspace, setActiveId]);

  const logQ = useEmailImportLog(switching ? undefined : id);
  const emailDisabled = useModuleDisabled('email_import');
  const log = logQ.data;

  if (logQ.isLoadingError) return <ErrorState error={logQ.error} onRetry={logQ.refetch} />;
  if (!log) return <LoadingState />;

  // Lo del atajo no depende de la importación por correo.
  const fromShortcut = !log.bank_schema;

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Confirmar importación" />
      <ProFeatureGate feature={fromShortcut ? 'quick_add' : 'import_email'}>
        {log.status !== 'pending' ? (
          <Reviewed log={log} />
        ) : emailDisabled && !fromShortcut ? (
          <Text className="text-warning py-4 text-sm">{emailDisabled}</Text>
        ) : (
          <TransactionForm importLog={log} prefill={prefillFrom(log)} header={<Origin log={log} />} />
        )}
      </ProFeatureGate>
    </Screen>
  );
}

/** Ya no está pendiente. Si la registró una regla, se puede deshacer: vuelve a quedar por
 * revisar y esta misma pantalla muestra el formulario. */
function Reviewed({ log }: { log: EmailImportLog }) {
  const undo = useUndoEmailImport();
  const { resulting_transaction: txnId } = log;

  async function onUndo() {
    try {
      await undo.mutateAsync(log.id);
      haptics.success();
    } catch (err) {
      notifyError(err, 'No se pudo deshacer.');
    }
  }

  return (
    <View className="gap-3 py-2">
      <Origin log={log} />
      <Text className="text-text-muted text-sm">
        {log.auto_registered
          ? `Se registró sola por tu regla: ${log.extracted_merchant}${
              log.extracted_amount ? `, ${formatMoney(log.extracted_amount, log.extracted_currency || 'USD')}` : ''
            }.`
          : 'Esta importación ya se revisó.'}
      </Text>
      {txnId ? (
        <Button
          label="Ver movimiento"
          onPress={() => {
            haptics.tap();
            router.push(`/transaction/${txnId}` as Href);
          }}
        />
      ) : null}
      {log.auto_registered ? (
        <Button label="Deshacer" variant="ghost" loading={undo.isPending} onPress={onUndo} />
      ) : null}
    </View>
  );
}

function Origin({ log }: { log: EmailImportLog }) {
  return (
    <View className="gap-2">
      <View className="gap-0.5 rounded-2xl bg-surface-2 px-4 py-3">
        <Text className="text-text-muted text-xs">{log.bank_name ? 'Del correo' : 'Del atajo'}</Text>
        <Text className="text-text text-sm" numberOfLines={2}>
          {log.raw_email_subject || 'Sin asunto'}
          {log.bank_name ? ` · ${log.bank_name}` : ''}
          {log.extracted_last4 ? ` ···· ${log.extracted_last4}` : ''}
        </Text>
      </View>
      {log.needs_review === 'currency' ? (
        <Text className="text-warning text-sm">
          El pago fue de {formatMoney(log.extracted_amount ?? '0', log.extracted_currency || 'USD')}. Poné el
          monto que te cobró la tarjeta.
        </Text>
      ) : null}
      {log.needs_review === 'duplicate' ? (
        <Text className="text-warning text-sm">
          Ya hay un movimiento igual en esas fechas. Si es otra compra, guardalo; si no, volvé y descartalo.
        </Text>
      ) : null}
    </View>
  );
}
