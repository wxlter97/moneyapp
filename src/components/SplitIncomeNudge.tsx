import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useTransactions } from '@/api/queries';
import { useAssignableWallets } from '@/api/queries/lookups';
import { Icon } from '@/components/ui/Icon';
import { formatMoney, toNumber } from '@/lib/money';
import { haptics } from '@/lib/haptics';
import { daysAgoISO } from '@/lib/date';
import { useUIStore } from '@/store/ui';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Un ingreso más chico que esto (un reembolso, una venta suelta) no se reparte. */
const MIN_SHARE_OF_MONTH = 0.2;

/** Cuando entra un ingreso grande, ofrece repartirlo. Se va al repartirlo o descartarlo. */
export function SplitIncomeNudge({ currency, monthIncome }: { currency: string; monthIncome: number }) {
  const colors = useColors();
  const handled = useUIStore((s) => s.splitHandled);
  const setHandled = useUIStore((s) => s.setSplitHandled);
  const hidden = useUIStore((s) => s.hideAmounts);
  const { data: wallets } = useAssignableWallets();
  const { data } = useTransactions({ type: 'income', date_after: daysAgoISO(3) });
  const latest = data?.find(
    (t) => !t.refund_of && t.currency === currency && toNumber(t.amount) >= monthIncome * MIN_SHARE_OF_MONTH,
  );
  const canSave = wallets.some((w) => w.purpose === 'savings' && w.currency === currency);
  if (!latest || latest.id === handled || !canSave) return null;

  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3">
      <Icon name="swap" size={18} color={colors.primary} />
      <Pressable
        onPress={() => {
          haptics.tap();
          router.push(
            `/split-income?amount=${latest.amount}&wallet=${latest.wallet}&transaction=${latest.id}`,
          );
        }}
        accessibilityRole="button"
        className="flex-1 active:opacity-60"
      >
        <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
          {hidden ? 'Te entró dinero' : `Te entraron ${formatMoney(toNumber(latest.amount), currency)}`}
        </Text>
        <Text className="text-text-muted text-xs">Repartilo entre pagos, ahorro y lo libre</Text>
      </Pressable>
      <Pressable
        onPress={() => {
          haptics.tap();
          setHandled(latest.id);
        }}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Descartar"
        className="active:opacity-60"
      >
        <Icon name="close" size={14} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}
