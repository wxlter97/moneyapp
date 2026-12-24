import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import {
  useCategories,
  useDeleteMerchantRule,
  useMerchantRules,
  useSaveMerchantRule,
  useWallets,
} from '@/api/queries';
import { errorMessage, fieldErrors } from '@/api/errors';
import { cardLabel, useAssignableWallets, walletOption } from '@/api/queries/lookups';
import type { MerchantRule, TransactionType, Wallet } from '@/api/types';
import { CategoryPickerField } from '@/components/CategoryGrid';
import { FormScroll } from '@/components/ui/FormScroll';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CategoryAvatar } from '@/components/ui/CategoryAvatar';
import { Icon } from '@/components/ui/Icon';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { usePullRefresh } from '@/components/ui/PullRefresh';
import { PickerRow } from '@/components/ui/PickerRow';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { haptics } from '@/lib/haptics';
import { notifyError } from '@/lib/notifyError';
import { formatMoney, toNumber } from '@/lib/money';
import { useUIStore } from '@/store/ui';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** «Comida», o «Transferencia a Apartamento · Alquiler». */
function describe(rule: MerchantRule): string {
  return rule.to_wallet
    ? [`Transferencia a ${rule.to_wallet_name}`, rule.category_name].filter(Boolean).join(' · ')
    : (rule.category_name ?? '');
}

/** «Solo de $31.12 · con ePay», o vacío si vale para todos sus pagos. */
function conditions(rule: MerchantRule, currency: string | undefined): string {
  return [
    rule.amount && `Solo de ${formatMoney(rule.amount, currency ?? 'USD')}`,
    rule.wallet &&
      `${rule.amount ? 'con' : 'Solo con'} ${rule.wallet_name}${rule.card_last4 ? ` ···· ${rule.card_last4}` : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const AUTO_LABEL = 'Se registra sin preguntar';

function merchantName(rule: MerchantRule): string {
  return rule.merchant || 'Cualquier comercio';
}

/** Qué categoría lleva siempre cada comercio, o a qué cartera se transfiere. Gana al
 * historial al sugerir. */
export default function MerchantRulesScreen() {
  const colors = useColors();
  const q = useMerchantRules();
  const categoriesQ = useCategories();
  const walletsQ = useWallets();
  const baseCurrency = useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.base_currency,
  );
  const remove = useDeleteMerchantRule();
  // La regla abierta en el formulario; 'new' para una nueva.
  const [editing, setEditing] = useState<MerchantRule | 'new' | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const refresh = usePullRefresh(q.isFetching && !q.isLoading, () => q.refetch());
  const rules = q.data ?? [];

  async function onDelete(id: string) {
    try {
      await remove.mutateAsync(id);
      haptics.success();
    } catch (err) {
      notifyError(err, 'No se pudo borrar la regla.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Reglas por comercio" />
      <FormScroll
        contentContainerClassName="gap-3 py-2"
        refreshControl={refresh}
      >
        <Text className="text-text-muted text-sm">
          Elegí a qué categoría va siempre un comercio, o a qué cartera se transfiere. Se usa al
          importar correos y con los Atajos; las de una tarjeta en particular, solo con correos. Si calzan varias, gana la más específica. No cambia lo que
          ya registraste.
        </Text>

        {editing ? (
          <RuleForm
            key={editing === 'new' ? 'new' : editing.id}
            rule={editing === 'new' ? null : editing}
            onClose={() => setEditing(null)}
          />
        ) : (
          <Button
            label="Nueva regla"
            variant="ghost"
            onPress={() => {
              haptics.tap();
              setEditing('new');
            }}
          />
        )}

        {q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : rules.length === 0 ? (
          editing ? null : (
            <EmptyState title="Sin reglas" hint="Por ejemplo: Uber siempre va a Transporte." />
          )
        ) : (
          <Card>
            {rules.map((rule, i) => {
              const only = conditions(
                rule,
                walletsQ.data?.find((w) => w.id === rule.wallet)?.currency ?? baseCurrency,
              );
              const category = categoriesQ.data?.find((c) => c.id === rule.category);
              return (
                <View key={rule.id} className={`flex-row items-center gap-3 py-3 ${i > 0 ? 'border-t border-border/30' : ''}`}>
                  {deletingId === rule.id ? (
                    <>
                      <Text className="text-text min-w-0 flex-1 text-sm">¿Borrar la regla de «{merchantName(rule)}»?</Text>
                      <Pressable onPress={() => setDeletingId(null)} accessibilityRole="button" hitSlop={8}>
                        <Text className="text-text-muted text-sm">Cancelar</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => onDelete(rule.id)}
                        disabled={remove.isPending}
                        accessibilityRole="button"
                        hitSlop={8}
                      >
                        <Text className="text-expense text-sm" style={{ fontFamily: fonts.semibold }}>
                          Borrar
                        </Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable
                        onPress={() => {
                          haptics.tap();
                          setEditing(rule);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Editar regla: ${[merchantName(rule), describe(rule), only, rule.auto_confirm && AUTO_LABEL].filter(Boolean).join(', ')}`}
                        className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-60"
                      >
                        <CategoryAvatar icon={category?.icon} color={category?.color} size={36} />
                        <View className="min-w-0 flex-1">
                          <Text className="text-text text-base" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
                            {merchantName(rule)}
                          </Text>
                          <Text className="text-text-muted text-xs" numberOfLines={1}>
                            {describe(rule)}
                          </Text>
                          {only ? (
                            <Text className="text-text-muted text-xs" numberOfLines={1}>
                              {only}
                            </Text>
                          ) : null}
                          {rule.auto_confirm ? (
                            <Text className="text-primary text-xs" numberOfLines={1}>
                              {AUTO_LABEL}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          haptics.tap();
                          setDeletingId(rule.id);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Borrar regla de ${merchantName(rule)}`}
                        hitSlop={8}
                      >
                        <Icon name="trash" size={16} color={colors.textMuted} />
                      </Pressable>
                    </>
                  )}
                </View>
              );
            })}
          </Card>
        )}
      </FormScroll>
    </Screen>
  );
}

/** «Cualquiera» en la lista de carteras. */
const ANY = '';

/** Las carteras para «Pagado con». Una con varias tarjetas se puede elegir entera o por
 * plástico (`<cartera>|<últimos 4>`). `current` se ofrece aunque ya no esté en la cartera. */
function payOptions(wallets: Wallet[], current: string, hideAmounts: boolean) {
  return wallets.flatMap((w) => {
    const all = walletOption(w, hideAmounts);
    const cards = [w.card_last4, ...(w.extra_cards ?? []).map((c) => c.last4)].filter(Boolean);
    const [currentWallet, currentCard] = current.split('|');
    if (currentWallet === w.id && currentCard && !cards.includes(currentCard)) cards.push(currentCard);
    if (cards.length < 2 && !(currentWallet === w.id && currentCard)) return [all];
    return [
      { ...all, label: `${w.name}, todas las tarjetas` },
      ...cards.map((last4) => ({
        value: `${w.id}|${last4}`,
        label: `${w.name} ${cardLabel(w, last4 as string)}`,
      })),
    ];
  });
}

function RuleForm({ rule, onClose }: { rule: MerchantRule | null; onClose: () => void }) {
  const colors = useColors();
  const [autoConfirm, setAutoConfirm] = useState(rule?.auto_confirm ?? false);
  const categoriesQ = useCategories();
  const save = useSaveMerchantRule();
  const [merchant, setMerchant] = useState(rule?.merchant ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(rule?.category ?? null);
  const [toWalletId, setToWalletId] = useState<string | null>(rule?.to_wallet ?? null);
  const [type, setType] = useState<TransactionType>(
    rule?.to_wallet
      ? 'transfer'
      : (categoriesQ.data?.find((c) => c.id === rule?.category)?.type ?? 'expense'),
  );
  const { data: wallets } = useAssignableWallets();
  const hideAmounts = useUIStore((s) => s.hideAmounts);
  const [picking, setPicking] = useState<'category' | 'wallet' | 'from' | null>(null);
  const [fromId, setFromId] = useState(
    rule?.wallet ? [rule.wallet, rule.card_last4].filter(Boolean).join('|') : ANY,
  );
  const [fromWallet = '', fromCard = ''] = fromId.split('|');
  const [amount, setAmount] = useState(rule?.amount ? toNumber(rule.amount).toFixed(2) : '');
  const amountNum = Number(amount.replace(',', '.'));
  const amountOk = !amount.trim() || (Number.isFinite(amountNum) && amountNum > 0);
  const walletOptions = wallets.map((w) => walletOption(w, hideAmounts));
  const isTransfer = type === 'transfer';
  const [error, setError] = useState<unknown>(null);
  const fields = error ? fieldErrors(error) : {};

  async function onSave() {
    setError(null);
    try {
      await save.mutateAsync({
        id: rule?.id,
        input: {
          merchant: merchant.trim(),
          category: categoryId,
          to_wallet: isTransfer ? toWalletId : null,
          wallet: fromWallet || null,
          card_last4: fromCard,
          amount: amount.trim() ? amountNum.toFixed(2) : null,
          auto_confirm: autoConfirm && type !== 'income',
        },
      });
      haptics.success();
      onClose();
    } catch (err) {
      haptics.error();
      setError(err);
    }
  }

  return (
    <Card title={rule ? 'Editar regla' : 'Nueva regla'}>
      <View className="gap-3">
        <TextField
          label="Si el comercio dice"
          value={merchant}
          onChangeText={setMerchant}
          placeholder={fromCard ? 'Cualquiera' : 'Uber'}
          maxLength={100}
          error={fields.merchant}
        />
        <Segmented
          value={type}
          onChange={(v) => {
            setType(v);
            setCategoryId(null);
          }}
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Ingreso' },
            { value: 'transfer', label: 'Transfer.' },
          ]}
        />
        {isTransfer ? (
          <PickerRow
            label="A"
            options={walletOptions.filter((o) => o.value !== fromWallet)}
            value={toWalletId}
            onChange={(v) => {
              setToWalletId(v);
              setPicking(null);
            }}
            open={picking === 'wallet'}
            onToggle={() => setPicking((v) => (v === 'wallet' ? null : 'wallet'))}
            error={fields.to_wallet}
          />
        ) : null}
        <CategoryPickerField
          label={isTransfer ? 'Categoría (opcional)' : 'Va a'}
          categories={categoriesQ.data ?? []}
          type={isTransfer ? 'all' : type}
          allowClear={isTransfer}
          value={categoryId}
          open={picking === 'category'}
          onToggle={() => setPicking((v) => (v === 'category' ? null : 'category'))}
          onChange={(v) => {
            setCategoryId(v || null);
            setPicking(null);
          }}
          loading={categoriesQ.isLoading}
          error={fields.category}
        />
        <PickerRow
          label="Pagado con"
          options={[{ value: ANY, label: 'Cualquiera' }, ...payOptions(wallets, fromId, hideAmounts)]}
          value={fromId}
          onChange={(v) => {
            setFromId(v);
            if (v.split('|')[0] === toWalletId) setToWalletId(null);
            setPicking(null);
          }}
          open={picking === 'from'}
          onToggle={() => setPicking((v) => (v === 'from' ? null : 'from'))}
          error={fields.wallet}
        />
        <TextField
          label="Solo si el monto es (opcional)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="Cualquiera"
          error={amountOk ? fields.amount : 'Ingresá un monto válido.'}
        />
        {/* Los correos sólo traen compras. */}
        {type !== 'income' ? (
          <View className="flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-text text-sm">Registrar sin preguntarme</Text>
              <Text className="text-text-muted text-xs">
                Cuando llega el correo del banco. Te avisa y se puede deshacer; si parece repetida o falta
                algo, queda por revisar.
              </Text>
            </View>
            <Switch
              value={autoConfirm}
              onValueChange={(v) => {
                haptics.selection();
                setAutoConfirm(v);
              }}
              accessibilityLabel="Registrar sin preguntarme"
              trackColor={{ true: colors.primary, false: colors.surface2 }}
              thumbColor="#FFFFFF"
            />
          </View>
        ) : null}
        {error && !fields.merchant && !fields.category && !fields.to_wallet && !fields.wallet && !fields.amount ? (
          <Text className="text-expense text-sm">{errorMessage(error, 'No se pudo guardar la regla.')}</Text>
        ) : null}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button label="Cancelar" variant="ghost" onPress={onClose} />
          </View>
          <View className="flex-1">
            <Button
              label="Guardar"
              disabled={
                (merchant.trim().length < 2 && !(fromCard && !merchant.trim())) || !amountOk || !(isTransfer ? toWalletId : categoryId)}
              loading={save.isPending}
              onPress={onSave}
            />
          </View>
        </View>
      </View>
    </Card>
  );
}
