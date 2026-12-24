import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { isAxiosError } from 'axios';
import { useLocalSearchParams } from 'expo-router';

import {
  useCategories,
  useConfirmEmailImport,
  useEmailImportLog,
  useModuleDisabled,
  useWallets,
} from '@/api/queries';
import { walletOption } from '@/api/queries/lookups';
import { errorMessage, fieldErrors } from '@/api/errors';
import type { CategoryType } from '@/api/types';
import { CategoryPickerField } from '@/components/CategoryGrid';
import { ProFeatureGate } from '@/components/ProFeatureGate';
import { FormScroll } from '@/components/ui/FormScroll';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { dismissModal, ModalHeader } from '@/components/ui/ModalHeader';
import { PickerRow } from '@/components/ui/PickerRow';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { haptics } from '@/lib/haptics';
import { todayISO } from '@/lib/date';
import { formatMoney, toNumber } from '@/lib/money';
import { toast } from '@/store/snackbar';
import { useUIStore } from '@/store/ui';
import { useColors } from '@/theme';

type OpenRow = 'category' | 'wallet' | null;

/**
 * Confirma una candidata de importación bancaria: hay que elegir categoría
 * (el correo no la trae) y se puede corregir cartera/monto/fecha/descripción
 * antes de crear la Transaction real.
 */
export default function ConfirmImportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const logQ = useEmailImportLog(id);
  const walletsQ = useWallets();
  const hideAmounts = useUIStore((s) => s.hideAmounts);
  const categoriesQ = useCategories();
  const confirm = useConfirmEmailImport();
  const emailDisabled = useModuleDisabled('email_import');
  // Lo del atajo no depende de la importación por correo.
  const fromShortcut = !!logQ.data && !logQ.data.bank_schema;
  const disabledMessage = fromShortcut ? null : emailDisabled;

  const [type, setType] = useState<CategoryType>('expense');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [walletId, setWalletId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [remember, setRemember] = useState(false);
  const [ruleMerchant, setRuleMerchant] = useState('');
  const [openRow, setOpenRow] = useState<OpenRow>(null);
  const [prefilled, setPrefilled] = useState(false);
  const [clashes, setClashes] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  // Precarga desde el correo en cuanto llegan los datos: se ajusta durante el
  // render (una sola vez, la guarda es `prefilled`) y no en un efecto, que
  // pintaba antes una pasada con el formulario vacío.
  if (!prefilled && logQ.data && walletsQ.data) {
    const log = logQ.data;
    setWalletId(log.wallet ?? walletsQ.data.find((w) => w.purpose === 'spending')?.id ?? null);
    // En otra moneda, ese número no es el que cobró la tarjeta.
    if (log.extracted_amount && log.needs_review !== 'currency') setAmount(toNumber(log.extracted_amount).toFixed(2));
    if (log.extracted_date) setDate(log.extracted_date);
    setDescription(log.extracted_merchant || log.raw_email_subject || '');
    // Adivinada por comercio (ver `suggested_category` en el backend) --
    // igual la puede cambiar antes de confirmar, esto solo ahorra el toque.
    setRuleMerchant(log.extracted_merchant);
    if (log.suggested_category) setCategoryId(log.suggested_category);
    setPrefilled(true);
  }

  const walletOptions = (walletsQ.data ?? []).map((w) => walletOption(w, hideAmounts));

  const duplicate = clashes || logQ.data?.needs_review === 'duplicate';
  const amountNum = Number(amount.replace(',', '.'));
  const canSubmit =
    Number.isFinite(amountNum) && amountNum > 0 && !!walletId && !!categoryId && !disabledMessage;

  async function onSubmit() {
    if (!id || !categoryId || !walletId) return;
    setFormError(null);
    setFields({});
    try {
      await confirm.mutateAsync({
        id,
        input: {
          category: categoryId,
          wallet: walletId,
          amount: amountNum.toFixed(2),
          date,
          description: description.trim(),
          ...(duplicate && { allow_duplicate: true }),
          ...(remember && ruleMerchant.trim() && { rule_merchant: ruleMerchant.trim() }),
        },
      });
      haptics.success();
      toast('Movimiento guardado.');
      dismissModal();
    } catch (err) {
      haptics.error();
      // Al cambiar el monto o la fecha puede coincidir con otra: el próximo toque la confirma.
      if (isAxiosError(err) && err.response?.status === 409) setClashes(true);
      setFields(fieldErrors(err));
      setFormError(errorMessage(err, 'No se pudo confirmar la importación.'));
    }
  }

  if (logQ.isLoadingError || walletsQ.isLoadingError) {
    return (
      <ErrorState
        error={logQ.error ?? walletsQ.error}
        onRetry={() => {
          logQ.refetch();
          walletsQ.refetch();
        }}
      />
    );
  }
  if (logQ.isLoading || !prefilled) return <LoadingState />;

  const log = logQ.data;

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Confirmar importación" />
      <ProFeatureGate feature={fromShortcut ? 'quick_add' : 'import_email'}>
      <View className="flex-1">
        <FormScroll contentContainerClassName="gap-4 py-2">
          {log ? (
            <View className="gap-0.5 rounded-2xl bg-surface-2 px-4 py-3">
              <Text className="text-text-muted text-xs">{log.bank_name ? 'Del correo' : 'Del atajo'}</Text>
              <Text className="text-text text-sm" numberOfLines={2}>
                {log.raw_email_subject || 'Sin asunto'}
                {log.bank_name ? ` · ${log.bank_name}` : ''}
              </Text>
            </View>
          ) : null}

          {disabledMessage ? <Text className="text-warning text-sm">{disabledMessage}</Text> : null}
          {log?.needs_review === 'currency' ? (
            <Text className="text-warning text-sm">
              El pago fue de {formatMoney(log.extracted_amount ?? '0', log.extracted_currency || 'USD')}. Poné el
              monto que te cobró la tarjeta.
            </Text>
          ) : null}
          {duplicate && !formError ? (
            <Text className="text-warning text-sm">
              Ya hay un gasto igual en esas fechas. Si es otra compra, guardalo; si no, volvé y descartalo.
            </Text>
          ) : null}
          {formError ? <Text className="text-expense text-sm">{formError}</Text> : null}

          <Segmented
            value={type}
            onChange={(v) => {
              setType(v);
              setCategoryId(null);
            }}
            options={[
              { value: 'expense', label: 'Gasto' },
              { value: 'income', label: 'Ingreso' },
            ]}
          />

          <View className="gap-1">
            <CategoryPickerField
              categories={categoriesQ.data ?? []}
              type={type}
              value={categoryId}
              open={openRow === 'category'}
              onToggle={() => setOpenRow((r) => (r === 'category' ? null : 'category'))}
              onChange={(v) => {
                setCategoryId(v || null);
                setOpenRow(null);
              }}
              loading={categoriesQ.isLoading}
              error={fields.category}
            />
            {log?.suggested_category_name && categoryId === log.suggested_category ? (
              <Text className="text-text-muted text-xs">
                {log.suggested_by === 'rule'
                  ? 'Por tu regla para este comercio'
                  : `Sugerida por compras anteriores en "${log.extracted_merchant}"`}
              </Text>
            ) : null}

            <PickerRow
              label="Cartera"
              options={walletOptions}
              value={walletId}
              onChange={(v) => {
                setWalletId(v);
                setOpenRow(null);
              }}
              open={openRow === 'wallet'}
              onToggle={() => setOpenRow((r) => (r === 'wallet' ? null : 'wallet'))}
              placeholder={walletsQ.isLoading ? 'Cargando…' : 'Elegir'}
              error={fields.wallet}
            />
          </View>

          {/* Si ya la puso la regla, no hay nada que recordar. */}
          {log?.extracted_merchant &&
          categoryId &&
          !(log.suggested_by === 'rule' && categoryId === log.suggested_category) ? (
            <View className="gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
              <View className="flex-row items-center justify-between gap-3">
                <Text className="text-text min-w-0 flex-1 text-sm">
                  Usar siempre {categoriesQ.data?.find((c) => c.id === categoryId)?.name} para este comercio
                </Text>
                <Switch
                  value={remember}
                  onValueChange={(v) => {
                    haptics.selection();
                    setRemember(v);
                  }}
                  accessibilityLabel="Usar siempre esta categoría para este comercio"
                  trackColor={{ true: colors.primary, false: colors.surface2 }}
                  thumbColor="#FFFFFF"
                />
              </View>
              {remember ? (
                <View className="gap-1">
                  <TextField
                    label="Si el comercio dice"
                    value={ruleMerchant}
                    onChangeText={setRuleMerchant}
                    maxLength={100}
                    error={fields.rule_merchant}
                  />
                  <Text className="text-text-muted text-xs">
                    Quitá lo que cambie de una compra a otra, como el número de sucursal.
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          <TextField
            label="Monto"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            error={fields.amount}
          />

          <DateField label="Fecha" value={date} onChange={setDate} maxToday />

          <TextField
            label="Descripción"
            value={description}
            onChangeText={setDescription}
            placeholder="Comercio o motivo"
            error={fields.description}
          />

          <Button label={duplicate ? 'Es otra compra, guardar' : 'Confirmar e importar'} disabled={!canSubmit} loading={confirm.isPending} onPress={onSubmit} />
        </FormScroll>
      </View>
      </ProFeatureGate>
    </Screen>
  );
}
