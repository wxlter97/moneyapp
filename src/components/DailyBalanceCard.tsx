import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useDailyBalance } from '@/api/queries';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { lowPoint, whenLabel } from '@/lib/dailyBalance';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { useUIStore } from '@/store/ui';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** El punto más bajo antes del próximo ingreso. Sin nada programado no dice nada útil. */
export function DailyBalanceCard({ currency }: { currency: string }) {
  const colors = useColors();
  const masked = useUIStore((s) => s.hideAmounts);
  const { data } = useDailyBalance();
  if (!data || !data.days.some((d) => d.events.length > 0)) return null;
  const low = lowPoint(data);
  const balance = toNumber(low.balance);
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        router.push('/daily-balance');
      }}
      accessibilityRole="button"
      className="flex-row items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 active:opacity-60"
    >
      <Icon name={balance < 0 ? 'alert' : 'trending'} size={18} color={balance < 0 ? colors.expense : colors.primary} />
      <View className="flex-1">
        <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
          {balance < 0 ? 'Te van a faltar ' : 'Lo más bajo que vas a tener: '}
          <Money
            value={Math.abs(balance)}
            currency={currency}
            masked={masked}
            tone={balance < 0 ? 'expense' : 'default'}
            className="text-sm font-semibold"
          />
        </Text>
        <Text className="text-text-muted text-xs">
          {whenLabel(low.date, data.days[0].date, data.next_income?.date)}
        </Text>
      </View>
      <Icon name="chevron-right" size={14} color={colors.textMuted} />
    </Pressable>
  );
}
