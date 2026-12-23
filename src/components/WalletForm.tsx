import { useMemo, useState } from 'react';
import { Linking, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';

import {
  useAIStatus,
  useArchiveWallet,
  useBankEmailSchemas,
  useCardProducts,
  useCreateWallet,
  useDeleteWallet,
  useGoalContributions,
  useGoalProjection,
  useHasFeature,
  useLoyaltyBanks,
  useSavingsInterestProjection,
  useSavingsPlan,
  useSplitWallet,
  useUnarchiveWallet,
  useUpdateWallet,
  useWallet,
  useWallets,
} from '@/api/queries';
import { errorMessage, fieldErrors } from '@/api/errors';
import {
  SAVINGS_INTEREST_COMPOUNDING_LABEL,
  SAVINGS_INTEREST_RATE_PERIOD_LABEL,
  type SavingsInterestCompounding,
  type SavingsInterestRatePeriod,
  type WalletCard,
  type WalletInput,
  type WalletKind,
  type WalletPurpose,
} from '@/api/types';
import { FormScroll } from '@/components/ui/FormScroll';
import { dismissModal } from '@/components/ui/ModalHeader';
import { AmountInput } from '@/components/ui/AmountInput';
import { Button } from '@/components/ui/Button';
import { WalletColorPicker } from '@/components/WalletColorPicker';
import { DateField } from '@/components/ui/DateField';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { Select } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { haptics } from '@/lib/haptics';
import { useWorkspaceStore } from '@/store/workspace';
import { toast } from '@/store/snackbar';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';
import { CURRENCIES } from '@/lib/currency';
import { formatYearMonth, todayISO } from '@/lib/date';
import { goalMonth, monthlyToReach } from '@/lib/goalPlan';
import { formatMoney, toNumber } from '@/lib/money';
import { moneyCalcUrl, type MoneyCalcSlug } from '@/lib/moneyCalc';

interface WalletFormProps {
  walletId?: string;
}

interface WalletPreset {
  key: string;
  label: string;
  purpose: WalletPurpose;
  kind: WalletKind;
  icon: IconName;
}

// Reemplaza los 2 selectores independientes que había antes (Tipo:
// Gasto/Ahorro/Deuda/Activo + Subtipo: Banco/Crédito/Efectivo/Otro, 8
// opciones entre los dos) -- se podían combinar cosas sin sentido (Ahorro +
// Crédito mostraba campos de tarjeta en una cartera de ahorro) y no quedaba
// claro cuáles combinaban. Una sola lista de carteras concretas, cada una
// ya con su `purpose`+`kind` correctos -- un paso, no dos, y sin
// combinaciones inválidas posibles. Sólo al CREAR: `kind` solo se sigue
// pudiendo cambiar después vía "Subtipo" (ver más abajo, sin tocar) --
// `purpose` nunca se cambia post-creación, igual que antes.
const WALLET_PRESETS: WalletPreset[] = [
  { key: 'bank', label: 'Cuenta / débito', purpose: 'spending', kind: 'bank', icon: 'bank' },
  { key: 'cash', label: 'Efectivo', purpose: 'spending', kind: 'cash', icon: 'cash' },
  { key: 'credit', label: 'Tarjeta de crédito', purpose: 'debt', kind: 'credit', icon: 'card' },
  { key: 'savings', label: 'Ahorro', purpose: 'savings', kind: 'bank', icon: 'star' },
  { key: 'loan', label: 'Préstamo / deuda', purpose: 'debt', kind: 'custom', icon: 'trending' },
  { key: 'asset', label: 'Activo', purpose: 'asset', kind: 'custom', icon: 'archive' },
  { key: 'other', label: 'Otra', purpose: 'spending', kind: 'custom', icon: 'hash' },
];

const KIND_OPTIONS: { value: WalletKind; label: string }[] = [
  { value: 'bank', label: 'Banco' },
  { value: 'credit', label: 'Crédito' },
  { value: 'cash', label: 'Efectivo' },
  { value: 'custom', label: 'Otro' },
];

export function WalletForm({ walletId }: WalletFormProps) {
  const colors = useColors();
  const editing = !!walletId;
  const existing = useWallet(walletId);
  const walletsQ = useWallets();
  const create = useCreateWallet();
  const update = useUpdateWallet();
  const remove = useDeleteWallet();
  const archive = useArchiveWallet();
  const unarchive = useUnarchiveWallet();
  const split = useSplitWallet();
  const aiStatus = useAIStatus();
  const canSplitWallet = useHasFeature('wallet_split');
  const canSeeStatements = useHasFeature('statements');

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [purpose, setPurpose] = useState<WalletPurpose>('spending');
  const [kind, setKind] = useState<WalletKind>('bank');
  const [color, setColor] = useState('');
  const [creditLimit, setCreditLimit] = useState('0.00');
  const [isArchived, setIsArchived] = useState(false);
  const [amount, setAmount] = useState('0.00');
  // Sólo para carteras que no son de deuda (que ya tienen su propio signo vía
  // "Debo"/"Me deben"): permite arrancar en descubierto, p. ej. una cuenta
  // bancaria o tarjeta que ya tenía saldo negativo al darla de alta.
  const [negativeBalance, setNegativeBalance] = useState(false);
  const [debtOwedToUs, setDebtOwedToUs] = useState(false); // deuda: "me deben"
  const [parentId, setParentId] = useState<string | null>(null);
  const [countsNet, setCountsNet] = useState(true);
  const [lowBalanceThreshold, setLowBalanceThreshold] = useState('0.00');
  const [isDefault, setIsDefault] = useState(false);
  const [goalAmount, setGoalAmount] = useState('0.00');
  const [goalDate, setGoalDate] = useState('');
  const [monthly, setMonthly] = useState('0.00');
  const [debtTotal, setDebtTotal] = useState('0.00');
  const [interestRate, setInterestRate] = useState('');
  const [savingsInterestRate, setSavingsInterestRate] = useState('');
  const [savingsInterestRatePeriod, setSavingsInterestRatePeriod] =
    useState<SavingsInterestRatePeriod>('annual');
  const [savingsInterestCompounding, setSavingsInterestCompounding] =
    useState<SavingsInterestCompounding>('monthly');
  const [dueDate, setDueDate] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [extraCards, setExtraCards] = useState<WalletCard[]>([]);
  const [bankSchemaId, setBankSchemaId] = useState<string | null>(null);
  // Producto de tarjeta: se elige en dos pasos (banco -> producto de ese
  // banco). `loyaltyBankId` es puramente de UI -- lo que de verdad se manda
  // es `cardProductId`.
  const [loyaltyBankId, setLoyaltyBankId] = useState<string | null>(null);
  const [cardProductId, setCardProductId] = useState<string | null>(null);
  const [billingDay, setBillingDay] = useState('');
  const [paymentDueDay, setPaymentDueDay] = useState('');
  const [minPaymentPct, setMinPaymentPct] = useState('');
  const [minPaymentFloor, setMinPaymentFloor] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [prefilled, setPrefilled] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [splittingOpen, setSplittingOpen] = useState(false);
  const [splitName, setSplitName] = useState('');
  const [splitError, setSplitError] = useState<string | null>(null);

  // Precarga al llegar la cartera, una vez y durante el render (guarda: `prefilled`)
  // -- no en un efecto, que pintaba antes una pasada con el formulario vacío.
  if (editing && !prefilled && existing.data) {
    const w = existing.data;
    setName(w.name);
    setCurrency(w.currency);
    setPurpose(w.purpose);
    setKind(w.kind);
    setColor(w.color ?? '');
    setCreditLimit(w.credit_limit ? toNumber(w.credit_limit).toFixed(2) : '0.00');
    setIsArchived(w.is_archived);
    const bal = toNumber(w.opening_balance);
    setDebtOwedToUs(w.purpose === 'debt' && bal > 0);
    setNegativeBalance(w.purpose !== 'debt' && bal < 0);
    setAmount(Math.abs(bal).toFixed(2));
    setParentId(w.parent);
    setCountsNet(w.counts_toward_net_worth);
    setLowBalanceThreshold(
      w.low_balance_threshold ? toNumber(w.low_balance_threshold).toFixed(2) : '0.00',
    );
    setIsDefault(w.is_default);
    setGoalAmount(w.goal_amount ? toNumber(w.goal_amount).toFixed(2) : '0.00');
    setGoalDate(w.goal_date ?? '');
    setMonthly(w.monthly_contribution ? toNumber(w.monthly_contribution).toFixed(2) : '0.00');
    setDebtTotal(w.purpose === 'debt' && w.goal_amount ? toNumber(w.goal_amount).toFixed(2) : '0.00');
    setInterestRate(w.interest_rate ? toNumber(w.interest_rate).toString() : '');
    setSavingsInterestRate(
      w.savings_interest_rate ? toNumber(w.savings_interest_rate).toString() : ''
    );
    setSavingsInterestRatePeriod(w.savings_interest_rate_period ?? 'annual');
    setSavingsInterestCompounding(w.savings_interest_compounding ?? 'monthly');
    setDueDate(w.due_date ?? '');
    setCardLast4(w.card_last4 ?? '');
    setExtraCards(w.extra_cards ?? []);
    setBankSchemaId(w.bank_schema);
    setCardProductId(w.card_product);
    setBillingDay(w.billing_cycle_day ? String(w.billing_cycle_day) : '');
    setPaymentDueDay(w.payment_due_day ? String(w.payment_due_day) : '');
    setMinPaymentPct(w.min_payment_pct ? toNumber(w.min_payment_pct).toString() : '');
    setMinPaymentFloor(w.min_payment_floor ? toNumber(w.min_payment_floor).toString() : '');
    setCounterparty(w.counterparty ?? '');
    setPrefilled(true);
  }

  const parentOptions = useMemo(
    () =>
      (walletsQ.data ?? [])
        .filter((w) => w.id !== walletId && w.purpose === purpose)
        .map((w) => ({ value: w.id, label: w.name })),
    [walletsQ.data, walletId, purpose],
  );

  const bankSchemasQ = useBankEmailSchemas();
  const bankOptions = useMemo(
    () => (bankSchemasQ.data ?? []).map((b) => ({ value: b.id, label: b.bank_name })),
    [bankSchemasQ.data],
  );

  // Producto de tarjeta (catálogo de lealtad): de acá salen los programas de
  // puntos/cashback/descuento que aplican a esta cartera. Sólo tiene sentido
  // en tarjetas de crédito (lo valida el backend). Selector en dos pasos:
  // primero el banco, después el producto DE ESE banco.
  const loyaltyBanksQ = useLoyaltyBanks();
  const loyaltyBankOptions = useMemo(
    () => (loyaltyBanksQ.data ?? []).map((b) => ({ value: b.id, label: b.name })),
    [loyaltyBanksQ.data],
  );

  const cardProductsQ = useCardProducts();
  const cardProductOptions = useMemo(
    () =>
      (cardProductsQ.data ?? [])
        .filter((p) => p.bank === loyaltyBankId)
        .map((p) => ({ value: p.id, label: p.name })),
    [cardProductsQ.data, loyaltyBankId],
  );

  // El banco es puramente derivado del producto ya guardado (no viaja en la
  // cartera) -- una vez que cargan los productos, se completa solo para que
  // el selector de dos pasos arranque coherente al editar.
  // Ajuste durante el render: se apaga solo cuando `loyaltyBankId` queda puesto.
  if (!loyaltyBankId && cardProductId && cardProductsQ.data) {
    const product = cardProductsQ.data.find((p) => p.id === cardProductId);
    if (product) setLoyaltyBankId(product.bank);
  }

  function onChangeLoyaltyBank(next: string) {
    setLoyaltyBankId(next || null);
    // Cambiar de banco invalida el producto elegido antes (era de otro banco).
    setCardProductId(null);
    // Es el mismo banco real, pero vive en OTRO catálogo (el de reenvío de
    // correos, ver `bankOptions`/`useBankEmailSchemas`) -- si hay uno con el
    // mismo nombre lo asignamos de una, así no hace falta elegir "Banco" dos
    // veces para lo mismo (ver el selector que se oculta más abajo cuando
    // ya hay uno elegido acá).
    const bank = loyaltyBanksQ.data?.find((b) => b.id === next);
    const matchingSchema = bank
      ? bankSchemasQ.data?.find((s) => s.bank_name.toLowerCase() === bank.name.toLowerCase())
      : undefined;
    setBankSchemaId(matchingSchema?.id ?? null);
  }

  const isDebt = purpose === 'debt';
  const isSavings = purpose === 'savings';
  // El plan reparte lo que faltaba al empezar el mes (igual que el backend).
  const plansQ = useSavingsPlan();
  const savedBeforeThisMonth = editing
    ? toNumber(existing.data?.current_balance) -
      toNumber(plansQ.data?.find((p) => p.wallet === walletId)?.contributed)
    : (negativeBalance ? -1 : 1) * toNumber(amount);
  // Campos de tarjeta: sólo tienen sentido según el SUBTIPO (`kind`), no el
  // `purpose` -- una cartera de efectivo o "personalizada" no tiene número
  // ni fechas de corte, sea de gasto o de deuda; y el corte/pago de tarjeta
  // sólo aplica a `kind=credit` (es lo único que soporta el estado de
  // cuenta en el backend).
  const cardNumberEligible = kind === 'bank' || kind === 'credit';
  const cardStatementEligible = kind === 'credit';

  function parseDay(value: string): number | null {
    const n = parseInt(value, 10);
    return Number.isFinite(n) && n >= 1 && n <= 31 ? n : null;
  }
  const amountNum = toNumber(amount);
  // Deuda: `amount` es lo PENDIENTE (fuente de verdad, como en el resto de
  // la app); lo "aportado" se deriva de `total - pendiente` para mostrar, y
  // es editable en el otro sentido (ver `onChangeAportado`) -- cálculo
  // bidireccional sin duplicar estado.
  const aportadoValue =
    isDebt && toNumber(debtTotal) > 0
      ? Math.max(0, toNumber(debtTotal) - amountNum).toFixed(2)
      : '0.00';

  function onChangeAportado(text: string) {
    const total = toNumber(debtTotal);
    setAmount(Math.max(0, total - toNumber(text)).toFixed(2));
  }

  const busy =
    create.isPending ||
    update.isPending ||
    remove.isPending ||
    archive.isPending ||
    unarchive.isPending ||
    split.isPending;
  const canSubmit = name.trim().length > 0 && !busy;

  function onChangePreset(preset: WalletPreset) {
    haptics.selection();
    setPurpose(preset.purpose);
    setKind(preset.kind);
    setParentId(null);
  }

  async function onToggleArchive() {
    if (!walletId) return;
    setFormError(null);
    try {
      if (isArchived) await unarchive.mutateAsync(walletId);
      else await archive.mutateAsync(walletId);
      toast(isArchived ? 'Cartera desarchivada.' : 'Cartera archivada.');
      dismissModal();
    } catch (err) {
      setFormError(errorMessage(err, 'No se pudo cambiar el archivado.'));
    }
  }

  async function onSubmit() {
    setFormError(null);
    setFields({});

    const signed = isDebt
      ? debtOwedToUs
        ? amountNum
        : -amountNum
      : negativeBalance
        ? -amountNum
        : amountNum;
    const goalAmountValue = isSavings
      ? toNumber(goalAmount) > 0
        ? toNumber(goalAmount).toFixed(2)
        : null
      : isDebt && toNumber(debtTotal) > 0
        ? toNumber(debtTotal).toFixed(2)
        : null;
    const payload: WalletInput = {
      name: name.trim(),
      // Sólo al crear: cambiarla después dejaría el saldo ya acumulado (y
      // las transacciones ya registradas) en la moneda vieja, sin convertir.
      ...(!editing && { currency }),
      purpose,
      kind,
      color: color || '',
      parent: parentId || null,
      opening_balance: signed.toFixed(2),
      counts_toward_net_worth: countsNet,
      low_balance_threshold:
        toNumber(lowBalanceThreshold) > 0 ? toNumber(lowBalanceThreshold).toFixed(2) : null,
      credit_limit:
        kind === 'credit' && toNumber(creditLimit) > 0
          ? toNumber(creditLimit).toFixed(2)
          : null,
      is_default: isDefault,
      goal_amount: goalAmountValue,
      goal_date: isSavings && goalDate ? goalDate : null,
      monthly_contribution:
        isSavings && toNumber(monthly) > 0 ? toNumber(monthly).toFixed(2) : null,
      savings_interest_rate:
        isSavings && savingsInterestRate.trim() ? toNumber(savingsInterestRate).toFixed(3) : null,
      ...(isSavings && {
        savings_interest_rate_period: savingsInterestRatePeriod,
        savings_interest_compounding: savingsInterestCompounding,
      }),
      // Una tarjeta de crédito tiene tasa aunque no se lleve como "deuda":
      // con ella se estima el interés de no pagar el contado (estado de cuenta).
      interest_rate:
        (isDebt || cardStatementEligible) && interestRate.trim() ? toNumber(interestRate).toFixed(2) : null,
      due_date: isDebt && kind !== 'credit' && dueDate ? dueDate : null,
      card_last4: cardNumberEligible && cardLast4.trim() ? cardLast4.trim() : null,
      extra_cards: cardNumberEligible ? extraCards : [],
      bank_schema: cardNumberEligible ? bankSchemaId || null : null,
      card_product: kind === 'credit' ? cardProductId || null : null,
      billing_cycle_day: cardStatementEligible ? parseDay(billingDay) : null,
      payment_due_day: cardStatementEligible ? parseDay(paymentDueDay) : null,
      min_payment_pct:
        cardStatementEligible && toNumber(minPaymentPct) > 0 ? toNumber(minPaymentPct).toFixed(2) : null,
      min_payment_floor:
        cardStatementEligible && toNumber(minPaymentFloor) > 0 ? toNumber(minPaymentFloor).toFixed(2) : null,
      counterparty: isDebt ? counterparty.trim() : '',
    };

    try {
      if (editing) await update.mutateAsync({ id: walletId!, input: payload });
      else await create.mutateAsync(payload);
      toast(editing ? 'Cambios guardados.' : 'Cartera creada.');
      dismissModal();
    } catch (err) {
      setFields(fieldErrors(err));
      setFormError(errorMessage(err, 'No se pudo guardar la cartera.'));
    }
  }

  async function onDelete() {
    if (!walletId) return;
    try {
      await remove.mutateAsync(walletId);
      toast('Cartera eliminada.');
      dismissModal();
    } catch (err) {
      setConfirmingDelete(false);
      setFormError(
        errorMessage(err, 'No se pudo eliminar (¿tiene sub-carteras o movimientos?).'),
      );
    }
  }

  async function onSplit() {
    if (!walletId || !splitName.trim()) return;
    setSplitError(null);
    try {
      await split.mutateAsync({ id: walletId, name: splitName.trim() });
      haptics.success();
      // El saldo/movimientos ya se fueron a la cuenta nueva -- lo que se
      // veía en este formulario (monto, meta, etc.) quedó viejo, así que
      // en vez de seguir mostrándolo se cierra: quien lo abra de nuevo va
      // a ver la cartera ya convertida en grupo, en 0.
      dismissModal();
    } catch (err) {
      setSplitError(errorMessage(err, 'No se pudo dividir la cartera.'));
    }
  }

  if (editing && existing.isLoading) return <LoadingState />;
  if (editing && existing.isLoadingError) {
    return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  }
  // `!prefilled`, aparte de `isLoading`: antes la precarga corría en un efecto
  // (después de pintar) y entre que la query resolvía y `setKind`/`setPurpose`/etc.
  // se aplicaban había un render de tránsito donde el formulario
  // ya no está "cargando" pero todavía muestra los defaults de cartera
  // nueva -- ahí es donde "Efectivo" se veía con Subtipo "Banco" (hallazgo
  // de la auditoría de producto, §11: confirmado contra el modelo, no era
  // un bug de datos -- `wallet.kind` llega bien, es una carrera de un solo
  // frame entre el fetch y el efecto que lo copia a estado local). Se
  // chequea después de `isError` a propósito: si la carga falla, `prefilled`
  // nunca se vuelve `true` (el efecto se corta antes con `!existing.data`),
  // así que este chequeo solo, sin el de arriba, dejaría el formulario
  // pegado en "Cargando…" para siempre en vez de mostrar el error.
  if (editing && !prefilled) return <LoadingState />;

  const amountLabel = isDebt
    ? debtOwedToUs
      ? 'Cuánto te deben'
      : 'Cuánto debés'
    : purpose === 'asset'
      ? 'Valor actual'
      : 'Saldo inicial';

  return (
    <View className="flex-1">
      <FormScroll contentContainerClassName="gap-4 py-3">
        <TextField
          label="Nombre"
          value={name}
          onChangeText={setName}
          placeholder="Cuenta corriente, Fondo de emergencias…"
          error={fields.name}
        />

        {!editing ? (
          <Select
            label="Moneda"
            value={currency}
            onChange={setCurrency}
            options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} — ${c.label}` }))}
          />
        ) : (
          <Text className="text-text-muted text-xs">
            Moneda: {currency} (no se puede cambiar después de crear la cartera)
          </Text>
        )}

        {!editing && aiStatus.data?.enabled ? (
          <Pressable
            onPress={() => {
              haptics.tap();
              router.replace('/statement-scan');
            }}
            accessibilityRole="button"
            className="flex-row items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-3 active:opacity-70"
          >
            <Icon name="camera" size={16} color={colors.primary} />
            <View className="flex-1">
              <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
                Crear desde un estado de cuenta
              </Text>
              <Text className="text-text-muted text-xs">
                Subí el PDF o una foto y llenamos los datos por vos.
              </Text>
            </View>
          </Pressable>
        ) : null}

        {!editing ? (
          <View className="gap-1.5">
            <Text className="text-text-muted text-sm">Tipo de cartera</Text>
            <View className="-m-1 flex-row flex-wrap">
              {WALLET_PRESETS.map((preset) => {
                const active = preset.purpose === purpose && preset.kind === kind;
                return (
                  <View key={preset.key} className="w-1/2 p-1">
                    <Pressable
                      onPress={() => onChangePreset(preset)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={preset.label}
                      className={`flex-row items-center gap-2.5 rounded-2xl border px-3 py-3 active:opacity-70 ${
                        active ? 'border-primary bg-primary/10' : 'border-border bg-surface'
                      }`}
                    >
                      <Icon name={preset.icon} size={18} color={active ? colors.primary : colors.textMuted} />
                      <Text
                        className={active ? 'text-primary flex-1 text-sm' : 'text-text flex-1 text-sm'}
                        style={active ? { fontFamily: fonts.semibold } : undefined}
                        numberOfLines={1}
                      >
                        {preset.label}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        ) : (
          <View className="gap-1.5">
            <Text className="text-text-muted text-sm">Subtipo</Text>
            <Segmented value={kind} onChange={setKind} options={KIND_OPTIONS} />
          </View>
        )}

        {kind === 'credit' ? (
          <AmountInput
            label="Límite de crédito (opcional)"
            value={creditLimit}
            onChangeText={setCreditLimit}
          />
        ) : null}

        {kind === 'credit' ? (
          <>
            <Select
              label="Banco emisor (opcional)"
              value={loyaltyBankId}
              onChange={onChangeLoyaltyBank}
              options={[{ value: '', label: 'Otro banco / ninguno' }, ...loyaltyBankOptions]}
              placeholder="Otro banco / ninguno"
            />
            {loyaltyBankId ? (
              <>
                <Select
                  label="Producto de ese banco"
                  value={cardProductId}
                  onChange={setCardProductId}
                  options={[{ value: '', label: 'Tarjeta genérica (sin recompensas)' }, ...cardProductOptions]}
                  placeholder="Tarjeta genérica (sin recompensas)"
                />
                {cardProductOptions.length === 0 ? (
                  <Text className="text-text-muted text-xs">
                    Este banco aún no tiene productos con recompensas en el catálogo; se guarda como
                    tarjeta genérica.
                  </Text>
                ) : null}
              </>
            ) : (
              <Text className="text-text-muted text-xs">
                Elegir banco y producto activa el cálculo de recompensas (puntos, cashback).
              </Text>
            )}
          </>
        ) : null}

        {kind === 'credit' && editing && existing.data?.card_product ? (
          <Pressable
            onPress={() => {
              haptics.tap();
              router.push('/loyalty');
            }}
            className="flex-row items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5 active:opacity-70"
            accessibilityRole="button"
          >
            <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
              Ver recompensas
            </Text>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}

        {isDebt ? (
          <>
            <Segmented
              value={debtOwedToUs ? 'favor' : 'contra'}
              onChange={(v) => setDebtOwedToUs(v === 'favor')}
              options={[
                { value: 'contra', label: 'Debo' },
                { value: 'favor', label: 'Me deben' },
              ]}
            />
            <AmountInput
              label="Monto total de la deuda"
              value={debtTotal}
              onChangeText={setDebtTotal}
            />
            <View className="flex-row gap-3">
              <View className="flex-1">
                <AmountInput
                  label={debtOwedToUs ? 'Falta que te paguen' : 'Te falta pagar'}
                  value={amount}
                  onChangeText={setAmount}
                />
              </View>
              <View className="flex-1">
                <AmountInput
                  label={debtOwedToUs ? 'Ya te pagaron' : 'Ya pagaste'}
                  value={aportadoValue}
                  onChangeText={onChangeAportado}
                />
              </View>
            </View>
          </>
        ) : (
          <>
            <AmountInput label={amountLabel} value={amount} onChangeText={setAmount} />
            <View className="flex-row items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
              <View className="flex-1 pr-2">
                <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                  Saldo negativo
                </Text>
                <Text className="text-text-muted text-xs">
                  Activalo si el saldo ya arranca en negativo (p. ej. un sobregiro).
                </Text>
              </View>
              <Switch
                value={negativeBalance}
                onValueChange={(v) => {
                  haptics.tap();
                  setNegativeBalance(v);
                }}
                trackColor={{ true: colors.primary, false: colors.surface2 }}
                thumbColor="#FFFFFF"
              />
            </View>
          </>
        )}

        {parentOptions.length > 0 ? (
          <View className="gap-1.5">
            <Select
              label="Dentro de otra cartera (opcional)"
              value={parentId}
              onChange={setParentId}
              options={[{ value: '', label: 'Ninguna (cartera independiente)' }, ...parentOptions]}
              placeholder="Ninguna (cartera independiente)"
            />
            <Text className="text-text-muted text-xs">
              Para agrupar: esta cartera pasa a ser un “bolsillo” de la elegida (p. ej. un ahorro dentro de
              tu cuenta) y el saldo de la cartera principal suma el de sus bolsillos.
            </Text>
          </View>
        ) : null}

        {isSavings ? (
          <>
            <AmountInput label="Meta (opcional)" value={goalAmount} onChangeText={setGoalAmount} />
            {toNumber(goalAmount) > 0 ? (
              <GoalDateField
                value={goalDate}
                onChange={setGoalDate}
                missing={toNumber(goalAmount) - savedBeforeThisMonth}
                currency={currency}
              />
            ) : null}
            <AmountInput
              label="Aportación mensual (opcional)"
              value={monthly}
              onChangeText={setMonthly}
            />
            {/* Proyección contra el historial REAL guardado -- no contra lo que
                se esté tipeando ahora mismo sin guardar todavía. */}
            {editing && existing.data?.purpose === 'savings' && existing.data?.goal_amount ? (
              <>
                <GoalProjectionCard walletId={walletId!} currency={existing.data.currency} />
                <CalculatorLink slug="ahorro-mensual" label="Ahorro mensual" />
              </>
            ) : null}
            {editing && existing.data?.purpose === 'savings' ? (
              <GoalContributionsCard walletId={walletId!} currency={existing.data.currency} />
            ) : null}

            <TextField
              label="Tasa de interés a ganar (opcional)"
              value={savingsInterestRate}
              onChangeText={(t) => setSavingsInterestRate(t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="3.5"
            />
            {savingsInterestRate.trim() ? (
              <>
                <Segmented
                  value={savingsInterestRatePeriod}
                  onChange={setSavingsInterestRatePeriod}
                  options={(['monthly', 'annual'] as const).map((v) => ({
                    value: v,
                    label: SAVINGS_INTEREST_RATE_PERIOD_LABEL[v],
                  }))}
                />
                <Select
                  label="Capitalización"
                  value={savingsInterestCompounding}
                  onChange={(v) => setSavingsInterestCompounding(v as SavingsInterestCompounding)}
                  options={(['daily', 'biweekly', 'monthly', 'annual'] as const).map((v) => ({
                    value: v,
                    label: SAVINGS_INTEREST_COMPOUNDING_LABEL[v],
                  }))}
                />
              </>
            ) : null}
            {editing && existing.data?.purpose === 'savings' && existing.data?.savings_interest_rate ? (
              <SavingsInterestProjectionCard walletId={walletId!} currency={existing.data.currency} />
            ) : null}
          </>
        ) : null}

        {isDebt ? (
          <>
            <TextField
              label="Tasa de interés % anual (opcional)"
              value={interestRate}
              onChangeText={(t) => setInterestRate(t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="12.5"
            />
            {/* En tarjetas de crédito el vencimiento ya lo cubre el "Día de
                pago" mensual (más abajo): una fecha única no tiene sentido
                para algo que se paga todos los meses. Sólo préstamos/deudas
                con una fecha final real. */}
            {kind !== 'credit' ? (
              <DateField
                label="Fecha final de la deuda (opcional)"
                value={dueDate || '2026-12-31'}
                onChange={setDueDate}
              />
            ) : null}
            <TextField
              label="Persona / entidad (opcional)"
              value={counterparty}
              onChangeText={setCounterparty}
            />
            {/* Proyección contra el historial REAL guardado -- no contra lo
                que se esté tipeando ahora mismo sin guardar todavía. */}
            {editing && existing.data?.purpose === 'debt' && existing.data?.goal_amount ? (
              <>
                <GoalProjectionCard walletId={walletId!} currency={existing.data.currency} debt />
                <CalculatorLink
                  slug={kind === 'credit' ? 'pago-tarjeta' : 'prestamo'}
                  label={kind === 'credit' ? 'Pago de tarjeta de crédito' : 'Préstamo'}
                />
              </>
            ) : null}
          </>
        ) : null}

        {cardNumberEligible ? (
          <>
            <TextField
              label={
                kind === 'credit'
                  ? 'Últimos 4 dígitos de la tarjeta (opcional)'
                  : 'Últimos 4 dígitos de tu tarjeta de débito (opcional)'
              }
              value={cardLast4}
              onChangeText={(t) => setCardLast4(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              placeholder="4242"
            />
            <ExtraCardsField value={extraCards} onChange={setExtraCards} />
            {/* En tarjetas de crédito con banco de recompensas ya elegido
                arriba, no se vuelve a preguntar el mismo banco acá (ver
                `onChangeLoyaltyBank`, que ya lo sincronizó). Sin ese banco de
                recompensas -- o en cuentas que no son de crédito -- este
                sigue siendo el único lugar para elegirlo. */}
            {bankOptions.length > 0 && !(kind === 'credit' && loyaltyBankId) ? (
              <Select
                label={
                  kind === 'credit'
                    ? 'Banco para importar correos (opcional)'
                    : 'Banco para importar correos de notificación (opcional)'
                }
                value={bankSchemaId}
                onChange={setBankSchemaId}
                options={[{ value: '', label: 'Ninguno / otro banco' }, ...bankOptions]}
                placeholder="Ninguno / otro banco"
              />
            ) : null}
            {kind === 'bank' ? (
              <Text className="text-text-muted text-xs">
                La tarjeta de débito usa el saldo de esta cuenta: registrá tus gastos con ella como
                transacciones de esta cartera. Aquí solo aparecen los bancos cuyos correos la app sabe leer.
              </Text>
            ) : null}
          </>
        ) : null}

        {cardStatementEligible ? (
          <>
            <View className="flex-row gap-3">
              <View className="flex-1">
                <TextField
                  label="Día de corte (opcional)"
                  value={billingDay}
                  onChangeText={(t) => setBillingDay(t.replace(/\D/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="15"
                />
              </View>
              <View className="flex-1">
                <TextField
                  label="Día de pago (opcional)"
                  value={paymentDueDay}
                  onChangeText={(t) => setPaymentDueDay(t.replace(/\D/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="5"
                />
              </View>
            </View>
            {/* Pago mínimo = max(piso, % del saldo al corte). Cada banco lo
                calcula distinto: sin ninguno de los dos, el estado de cuenta
                no inventa un mínimo. */}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <TextField
                  label="Pago mínimo % (opcional)"
                  value={minPaymentPct}
                  onChangeText={(t) => setMinPaymentPct(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="5"
                />
              </View>
              <View className="flex-1">
                <TextField
                  label="Mínimo fijo (opcional)"
                  value={minPaymentFloor}
                  onChangeText={(t) => setMinPaymentFloor(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="25.00"
                />
              </View>
            </View>
            {!isDebt ? (
              <TextField
                label="Tasa de interés % anual (opcional)"
                value={interestRate}
                onChangeText={(t) => setInterestRate(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="36"
              />
            ) : null}
            {editing && existing.data?.billing_cycle_day && canSeeStatements !== false ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  router.push(`/statement/${walletId}`);
                }}
                className="flex-row items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5 active:opacity-70"
                accessibilityRole="button"
              >
                <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                  Ver estado de cuenta
                </Text>
                <Icon name="chevron-right" size={16} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </>
        ) : null}

        <WalletColorPicker value={color} onChange={setColor} />

        <View className="flex-row items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
          <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
            Cuenta para el patrimonio neto
          </Text>
          <Switch
            value={countsNet}
            onValueChange={(v) => {
              haptics.tap();
              setCountsNet(v);
            }}
            trackColor={{ true: colors.primary, false: colors.surface2 }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View className="gap-1.5 rounded-xl bg-surface-2 px-3 py-2.5">
          <AmountInput
            label="Avisar de saldo bajo"
            value={lowBalanceThreshold}
            onChangeText={setLowBalanceThreshold}
            currency={currency}
          />
          <Text className="text-text-muted text-xs">
            Te avisamos si el saldo cae por debajo de este monto. Dejalo en 0 para no recibir aviso.
          </Text>
        </View>

        <View className="flex-row items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
          <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
            Preseleccionar al crear transacciones
          </Text>
          <Switch
            value={isDefault}
            onValueChange={(v) => {
              haptics.tap();
              setIsDefault(v);
            }}
            trackColor={{ true: colors.primary, false: colors.surface2 }}
            thumbColor="#FFFFFF"
          />
        </View>

        {formError ? <Text className="text-expense text-sm">{formError}</Text> : null}

        <Button
          label={editing ? 'Guardar cambios' : 'Crear cartera'}
          loading={create.isPending || update.isPending}
          disabled={!canSubmit}
          onPress={onSubmit}
        />

        {editing && !confirmingDelete && !splittingOpen ? (
          <View className="items-center gap-3 py-2">
            <Pressable
              onPress={() => {
                haptics.tap();
                onToggleArchive();
              }}
              disabled={busy}
              className="active:opacity-60"
              accessibilityRole="button"
            >
              <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
                {isArchived ? 'Desarchivar cartera' : 'Archivar cartera'}
              </Text>
            </Pressable>
            {canSplitWallet !== false ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  setSplitError(null);
                  setSplittingOpen(true);
                }}
                disabled={busy}
                className="active:opacity-60"
                accessibilityRole="button"
              >
                <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
                  Dividir cartera…
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                haptics.tap();
                setConfirmingDelete(true);
              }}
              disabled={busy}
              className="active:opacity-60"
              accessibilityRole="button"
            >
              <Text className="text-expense text-sm" style={{ fontFamily: fonts.semibold }}>
                Eliminar cartera
              </Text>
            </Pressable>
          </View>
        ) : null}

        {editing && splittingOpen ? (
          <View className="gap-3 rounded-2xl bg-surface-2 p-3">
            <Text className="text-text text-sm">
              Creá una cuenta nueva con el saldo y los movimientos de &quot;{name}&quot;, y dejá a &quot;{name}&quot;
              en 0 -- pasa a ser solo un grupo que suma sus cuentas. Útil para agruparla con otras
              carteras después.
            </Text>
            <TextField
              label="Nombre de la cuenta nueva"
              value={splitName}
              onChangeText={setSplitName}
              placeholder="Ej. Cuenta de banco"
              autoFocus
            />
            {splitError ? <Text className="text-expense text-sm">{splitError}</Text> : null}
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Cancelar"
                  variant="ghost"
                  onPress={() => {
                    setSplittingOpen(false);
                    setSplitName('');
                    setSplitError(null);
                  }}
                />
              </View>
              <View className="flex-1">
                <Button
                  label="Dividir"
                  loading={split.isPending}
                  disabled={!splitName.trim()}
                  onPress={onSplit}
                />
              </View>
            </View>
          </View>
        ) : null}

        {editing && confirmingDelete ? (
          <View className="gap-2 rounded-2xl bg-expense/10 p-3">
            <Text className="text-text text-sm">¿Eliminar esta cartera?</Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Cancelar"
                  variant="ghost"
                  onPress={() => setConfirmingDelete(false)}
                />
              </View>
              <View className="flex-1">
                <Button label="Eliminar" loading={remove.isPending} onPress={onDelete} />
              </View>
            </View>
          </View>
        ) : null}
      </FormScroll>
    </View>
  );
}

/** Enlace a la calculadora de `money-calc` (repo aparte, sin API -- ver
 * `lib/moneyCalc.ts`) que corresponde a esta cartera. Sólo abre una URL, no
 * precarga montos todavía. */
function CalculatorLink({ slug, label }: { slug: MoneyCalcSlug; label: string }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        Linking.openURL(moneyCalcUrl(slug));
      }}
      className="flex-row items-center gap-1.5 self-start py-1 active:opacity-60"
      accessibilityRole="button"
    >
      <Icon name="calculator" size={13} color={colors.primary} />
      <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
        Calculadora: {label}
      </Text>
    </Pressable>
  );
}

/** La fecha de la meta y lo que implica apartar al mes, en vivo. Sin fecha no se
 * muestra ninguna: un valor de relleno parecería guardado. */
function GoalDateField({
  value,
  onChange,
  missing,
  currency,
}: {
  value: string;
  onChange: (date: string) => void;
  missing: number;
  currency: string;
}) {
  const colors = useColors();
  const today = todayISO();
  if (!value) {
    return (
      <Pressable
        onPress={() => {
          haptics.selection();
          onChange(`${Number(today.slice(0, 4)) + 1}-${today.slice(5, 7)}-01`);
        }}
        accessibilityRole="button"
        className="flex-row items-center gap-2 active:opacity-60"
      >
        <Icon name="calendar" size={16} color={colors.primary} />
        <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
          Agregar fecha objetivo
        </Text>
      </Pressable>
    );
  }
  const perMonth = monthlyToReach(missing, value, today);
  return (
    <View className="gap-2">
      <DateField label="Fecha objetivo" value={value} onChange={onChange} />
      <View className="flex-row items-start justify-between gap-3">
        <Text className={`min-w-0 flex-1 text-sm ${perMonth == null ? 'text-warning' : 'text-text-muted'}`}>
          {perMonth == null
            ? 'Esa fecha ya pasó.'
            : perMonth === 0
              ? 'Ya tenés lo de esta meta.'
              : `Apartá ${formatMoney(perMonth, currency)} al mes para llegar en ${goalMonth(value)}.`}
        </Text>
        <Pressable
          onPress={() => {
            haptics.selection();
            onChange('');
          }}
          accessibilityRole="button"
          accessibilityLabel="Quitar fecha objetivo"
          hitSlop={10}
          className="active:opacity-60"
        >
          <Text className="text-text-muted text-sm">Quitar</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** "A este ritmo la alcanzás / la saldás en N meses" -- ver
 * `services.goal_projection` en el backend (para deudas, ya incorpora el
 * interés vía amortización). Silenciosa mientras carga o si falla: no es
 * crítico para poder seguir editando la cartera. */
function GoalProjectionCard({
  walletId,
  currency,
  debt = false,
}: {
  walletId: string;
  currency: string;
  debt?: boolean;
}) {
  const q = useGoalProjection(walletId, true);
  const data = q.data;
  if (q.isLoading || q.isLoadingError || !data) return null;

  if (data.months_to_goal === 0) {
    return (
      <View className="bg-surface-2 rounded-2xl px-4 py-3">
        <Text className="text-income text-sm" style={{ fontFamily: fonts.semibold }}>
          {debt ? '🎉 ¡Ya la saldaste!' : '🎉 ¡Ya alcanzaste tu meta!'}
        </Text>
      </View>
    );
  }

  if (data.months_to_goal == null) {
    return (
      <View className="bg-surface-2 rounded-2xl px-4 py-3">
        <Text className="text-text-muted text-sm">
          {debt
            ? 'Todavía no hay ritmo de pago suficiente para proyectar cuándo la saldás (o el pago no alcanza a cubrir el interés).'
            : 'Todavía no hay ritmo de ahorro suficiente para proyectar cuándo la alcanzás.'}
        </Text>
      </View>
    );
  }

  const [py, pm] = (data.projected_date ?? '').split('-').map(Number);

  return (
    <View className={`gap-1 rounded-2xl px-4 py-3 ${data.on_track ? 'bg-surface-2' : 'bg-warning/10'}`}>
      <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
        A este ritmo la {debt ? 'saldás' : 'alcanzás'} en {data.months_to_goal}{' '}
        {data.months_to_goal === 1 ? 'mes' : 'meses'}
      </Text>
      <Text className="text-text-muted text-xs">
        ~{formatMoney(data.monthly_rate, currency)}/mes · {debt ? 'debés' : 'faltan'}{' '}
        {formatMoney(data.remaining, currency)}
        {py ? ` · ${formatYearMonth({ year: py, month: pm })}` : ''}
      </Text>
      {data.on_track === false ? (
        <Text className="text-warning text-xs">Vas más lento que tu fecha objetivo.</Text>
      ) : null}
    </View>
  );
}

/** Cuánto puso cada miembro en esta cartera de ahorro -- sólo en un
 * presupuesto compartido (con una sola persona no dice nada nuevo). Ver
 * `services.goal_contributions` en el backend. */
function GoalContributionsCard({ walletId, currency }: { walletId: string; currency: string }) {
  const colors = useColors();
  const memberCount = useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.member_count ?? 1,
  );
  const q = useGoalContributions(walletId, memberCount > 1);
  const data = q.data;
  if (memberCount <= 1 || !data || data.members.length === 0) return null;

  return (
    <View className="gap-2 rounded-2xl bg-surface-2 px-4 py-3">
      <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
        Quién aportó
      </Text>
      {data.members.map((m) => (
        <View key={m.user ?? 'none'} className="gap-1">
          <View className="flex-row items-center justify-between">
            <Text className="text-text text-sm" numberOfLines={1}>
              {m.name}
            </Text>
            <Text className="text-text-muted text-xs">
              {formatMoney(m.net, currency)}
              {toNumber(m.withdrawn) > 0 ? ` (sacó ${formatMoney(m.withdrawn, currency)})` : ''}
            </Text>
          </View>
          <View className="h-1.5 overflow-hidden rounded-full bg-border/40">
            <View
              className="h-full rounded-full"
              style={{ width: `${Math.min(100, m.share_pct)}%`, backgroundColor: colors.income }}
            />
          </View>
        </View>
      ))}
      {toNumber(data.opening_balance) > 0 ? (
        <Text className="text-text-muted text-xs">
          Más {formatMoney(data.opening_balance, currency)} de saldo inicial.
        </Text>
      ) : null}
    </View>
  );
}

function SavingsInterestProjectionCard({
  walletId,
  currency,
}: {
  walletId: string;
  currency: string;
}) {
  const today = new Date();
  const q = useSavingsInterestProjection(walletId, true, today.getFullYear(), today.getMonth() + 1);
  const data = q.data;
  if (q.isLoading || q.isLoadingError || !data) return null;

  return (
    <View className="gap-1 rounded-2xl bg-surface-2 px-4 py-3">
      <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
        Interés estimado este mes: ~{formatMoney(data.estimated_interest, currency)}
      </Text>
      <Text className="text-text-muted text-xs">
        {data.annual_rate_pct}% anual · capitalización {SAVINGS_INTEREST_COMPOUNDING_LABEL[data.compounding]}
        {data.is_partial_month ? ' · mes en curso, es una proyección' : ''}
      </Text>
    </View>
  );
}

/**
 * Plásticos adicionales de la MISMA cuenta (titular + adicionales
 * comparten saldo/límite/estado de cuenta -- ver docstring de `WalletCard`
 * en el backend): una compra con cualquiera de ellos cae en esta cartera.
 * Reemplazo completo al guardar (como `TagPicker`), no altas/bajas
 * incrementales contra el servidor.
 */
function ExtraCardsField({
  value,
  onChange,
}: {
  value: WalletCard[];
  onChange: (cards: WalletCard[]) => void;
}) {
  const colors = useColors();
  const [adding, setAdding] = useState(false);
  const [draftLast4, setDraftLast4] = useState('');
  const [draftLabel, setDraftLabel] = useState('');

  function cancelAdd() {
    setAdding(false);
    setDraftLast4('');
    setDraftLabel('');
  }

  function commitAdd() {
    if (draftLast4.length !== 4) return;
    if (value.some((c) => c.last4 === draftLast4)) return;
    haptics.tap();
    onChange([...value, { last4: draftLast4, label: draftLabel.trim() }]);
    cancelAdd();
  }

  function remove(last4: string) {
    haptics.tap();
    onChange(value.filter((c) => c.last4 !== last4));
  }

  return (
    <View className="gap-1.5">
      <Text className="text-text-muted text-sm">Tarjetas adicionales (misma cuenta, opcional)</Text>
      <Text className="text-text-muted text-xs">
        Titular + adicionales de esta tarjeta: una compra con cualquiera cae acá.
      </Text>

      {value.map((c) => (
        <View
          key={c.last4}
          className="flex-row items-center justify-between rounded-xl border border-border bg-surface px-3 py-2.5"
        >
          <Text className="text-text text-sm">
            ···{c.last4}
            {c.label ? `  ·  ${c.label}` : ''}
          </Text>
          <Pressable
            onPress={() => remove(c.last4)}
            accessibilityRole="button"
            accessibilityLabel={`Quitar tarjeta terminada en ${c.last4}`}
            hitSlop={8}
          >
            <Icon name="close" size={14} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}

      {adding ? (
        <View className="gap-2 rounded-xl border border-primary bg-surface p-3">
          <View className="flex-row gap-2">
            <TextInput
              autoFocus
              value={draftLast4}
              onChangeText={(t) => setDraftLast4(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              placeholder="1234"
              placeholderTextColor={colors.textMuted}
              maxLength={4}
              accessibilityLabel="Últimos 4 dígitos de la tarjeta adicional"
              className="h-10 w-20 rounded-xl border border-border bg-surface-2 px-3 text-text text-sm"
            />
            <TextInput
              value={draftLabel}
              onChangeText={setDraftLabel}
              onSubmitEditing={commitAdd}
              placeholder='Etiqueta (opcional, ej. "Adicional")'
              placeholderTextColor={colors.textMuted}
              maxLength={50}
              accessibilityLabel="Etiqueta de la tarjeta adicional"
              className="h-10 flex-1 rounded-xl border border-border bg-surface-2 px-3 text-text text-sm"
            />
          </View>
          <View className="flex-row gap-3">
            <Pressable onPress={commitAdd} disabled={draftLast4.length !== 4} accessibilityRole="button">
              <Text
                className={draftLast4.length === 4 ? 'text-primary text-xs' : 'text-text-muted text-xs'}
                style={{ fontFamily: fonts.semibold }}
              >
                Agregar
              </Text>
            </Pressable>
            <Pressable onPress={cancelAdd} accessibilityRole="button">
              <Text className="text-text-muted text-xs">Cancelar</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={() => {
            haptics.tap();
            setAdding(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Agregar tarjeta adicional"
          className="flex-row items-center gap-1.5 self-start py-1 active:opacity-60"
        >
          <Icon name="plus" size={12} color={colors.primary} />
          <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
            Agregar tarjeta
          </Text>
        </Pressable>
      )}
    </View>
  );
}
