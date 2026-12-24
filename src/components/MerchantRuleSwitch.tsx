import { Pressable, Switch, Text, View } from 'react-native';

import type { Category, EmailImportLog, Wallet } from '@/api/types';
import { cardLabel } from '@/api/queries/lookups';
import { Icon } from '@/components/ui/Icon';
import { TextField } from '@/components/ui/TextField';
import { haptics } from '@/lib/haptics';
import { formatMoney } from '@/lib/money';
import { useColors } from '@/theme';

export interface NewMerchantRule {
  merchant: string;
  /** Sólo para pagos de este mismo monto. */
  sameAmount: boolean;
  /** Sólo para pagos con esta misma cartera. */
  sameWallet: boolean;
  /** Sólo con este mismo plástico; ahí `merchant` vacío es cualquier comercio. */
  sameCard: boolean;
  /** Las próximas se registran sin confirmar. */
  autoConfirm: boolean;
}

/** «Hacer siempre lo mismo con este comercio», al confirmar una importación. `value` es
 * la regla que se va a guardar, o `null` si no se pidió. */
export function MerchantRuleSwitch({
  log,
  category,
  toWallet,
  wallet,
  isTransfer,
  value,
  onChange,
  error,
}: {
  log: EmailImportLog;
  category: Category | undefined;
  toWallet: Wallet | undefined;
  /** Con la que se pagó. */
  wallet: Wallet | undefined;
  isTransfer: boolean;
  value: NewMerchantRule | null;
  onChange: (rule: NewMerchantRule | null) => void;
  error?: string;
}) {
  const colors = useColors();
  if (!log.extracted_merchant || !(isTransfer ? toWallet : category)) return null;

  // Si ya lo puso la regla, no hay nada que recordar.
  const alreadyRule =
    log.suggested_by === 'rule' &&
    (isTransfer
      ? toWallet?.id === log.suggested_transfer?.to_wallet &&
        (category?.id ?? null) === log.suggested_transfer?.category
      : category?.id === log.suggested_category);
  if (alreadyRule) {
    return <Text className="text-text-muted text-xs">Por tu regla para este comercio</Text>;
  }

  const last4 = log.extracted_last4;
  // Con un solo plástico es lo mismo que la cartera.
  const canPickCard =
    !!last4 && !!wallet && (wallet.extra_cards?.length > 0 || wallet.card_last4 !== last4);
  const anyMerchant = !!value?.sameCard && !value.merchant.trim();
  const what = anyMerchant ? 'todo lo de esta tarjeta' : 'lo de este comercio';
  const target = isTransfer
    ? `Transferir siempre a ${toWallet?.name}${category ? `, en ${category.name},` : ''} ${what}`
    : `Usar siempre ${category?.name} para ${anyMerchant ? what : 'este comercio'}`;

  return (
    <View className="gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-text min-w-0 flex-1 text-sm">{target}</Text>
        <Switch
          value={value !== null}
          onValueChange={(on) => {
            haptics.selection();
            onChange(
              on
                ? {
                    merchant: log.extracted_merchant,
                    sameAmount: false,
                    sameWallet: false,
                    sameCard: false,
                    autoConfirm: false,
                  }
                : null,
            );
          }}
          accessibilityLabel="Hacer siempre lo mismo con este comercio"
          trackColor={{ true: colors.primary, false: colors.surface2 }}
          thumbColor="#FFFFFF"
        />
      </View>
      {value !== null ? (
        <>
          <View className="gap-1">
            <TextField
              label="Si el comercio dice"
              value={value.merchant}
              onChangeText={(merchant) => onChange({ ...value, merchant })}
              maxLength={100}
              error={error}
            />
            <Text className="text-text-muted text-xs">
              {value.sameCard
                ? 'Dejalo vacío para que valga en cualquier comercio.'
                : 'Quitá lo que cambie de una compra a otra, como el número de sucursal.'}
            </Text>
          </View>
          {/* En otra moneda, el monto del siguiente correo no se puede comparar. */}
          {log.extracted_amount && log.needs_review !== 'currency' ? (
            <Condition
              label={`Solo si es de ${formatMoney(log.extracted_amount, wallet?.currency ?? 'USD')}`}
              checked={value.sameAmount}
              onToggle={() => onChange({ ...value, sameAmount: !value.sameAmount })}
            />
          ) : null}
          {canPickCard ? (
            <Condition
              label={`Solo si se paga con la tarjeta ${cardLabel(wallet, last4)}`}
              checked={value.sameCard}
              onToggle={() => onChange({ ...value, sameCard: !value.sameCard })}
            />
          ) : null}
          {/* La tarjeta ya es de esa cartera. */}
          {wallet && !value.sameCard ? (
            <Condition
              label={`Solo si se paga con ${wallet.name}`}
              checked={value.sameWallet}
              onToggle={() => onChange({ ...value, sameWallet: !value.sameWallet })}
            />
          ) : null}
          {/* Lo del atajo con una regla ya se registra solo. */}
          {log.bank_schema ? (
            <View className="border-t border-border/40 pt-2">
              <Condition
                label="Registrar las próximas sin preguntarme"
                checked={value.autoConfirm}
                onToggle={() => onChange({ ...value, autoConfirm: !value.autoConfirm })}
              />
              <Text className="text-text-muted text-xs">
                Te avisa y se puede deshacer. Si parece repetida o falta algo, queda por revisar.
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function Condition({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onToggle();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      className="flex-row items-center gap-3 py-1 active:opacity-60"
    >
      <View
        className={`h-5 w-5 items-center justify-center rounded border ${
          checked ? 'border-primary bg-primary' : 'border-border'
        }`}
      >
        {checked ? <Icon name="check" size={13} color={colors.primaryFg} /> : null}
      </View>
      <Text className="text-text min-w-0 flex-1 text-sm">{label}</Text>
    </Pressable>
  );
}
