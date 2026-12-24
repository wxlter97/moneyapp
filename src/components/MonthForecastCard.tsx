import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useMonthForecast } from '@/api/queries';
import type { MonthForecast } from '@/api/types';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { formatShortDate } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { useUIStore } from '@/store/ui';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Con cuánto cierra el mes a este ritmo y cuánto se puede gastar por día. No es
 * crítica: mientras carga o si falla, no ocupa lugar. */
export function MonthForecastCard({ currency }: { currency: string }) {
  const { data } = useMonthForecast();
  return data ? <Forecast data={data} currency={currency} /> : null;
}

function Forecast({ data, currency }: { data: MonthForecast; currency: string }) {
  const colors = useColors();
  const masked = useUIStore((s) => s.hideAmounts);
  const [open, setOpen] = useState(false);

  const money = { currency, masked };
  const closing = data.closing == null ? null : toNumber(data.closing);
  const pace = toNumber(data.daily_pace);
  const safe = toNumber(data.safe_daily);
  const tooFast = data.daily_pace != null && pace > safe + 0.005;

  return (
    <Card title="Cómo cerrás el mes">
      <Pressable
        onPress={() => {
          haptics.tap();
          setOpen((v) => !v);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? 'Oculta el cálculo' : 'Muestra el cálculo'}
        className="gap-3 active:opacity-70"
      >
        {closing == null ? (
          <Text className="text-text-muted text-sm">
            Con una semana de movimientos podré decirte con cuánto cerrás.
          </Text>
        ) : (
          <View className="gap-0.5">
            <Text className="text-text-muted text-xs">
              {closing < 0 ? 'A este ritmo te van a faltar' : 'A este ritmo cerrás con'}
            </Text>
            <Money
              hero
              value={Math.abs(closing)}
              currency={currency}
              masked={masked}
              tone={closing < 0 ? 'expense' : 'default'}
              className="text-[28px] leading-[32px]"
            />
          </View>
        )}

        <View className="flex-row items-center gap-2">
          <Icon
            name={tooFast ? 'alert' : 'check'}
            size={14}
            color={tooFast ? colors.warning : colors.income}
          />
          <Text className="text-text min-w-0 flex-1 text-sm">
            {safe > 0 ? (
              <>
                Podés gastar{' '}
                <Money value={safe} currency={currency} masked={masked} className="text-sm font-semibold" /> al día
                {data.safe_daily_basis === 'budget' ? ' sin pasarte del presupuesto' : ''}
              </>
            ) : data.safe_daily_basis === 'budget' ? (
              'Ya usaste tu presupuesto'
            ) : (
              'Lo que tenés ya está comprometido'
            )}
            {data.daily_pace != null ? (
              <Text className="text-text-muted">
                {' · '}tu promedio diario es <Money value={pace} currency={currency} masked={masked} tone="muted" className="text-sm" />
              </Text>
            ) : null}
          </Text>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textMuted} />
        </View>
      </Pressable>

      {open ? (
        <View className="mt-3 gap-2 border-t border-border/60 pt-3">
          <Line {...money} label="Tenés hoy" hint="Menos lo que debés en tarjetas" value={toNumber(data.available)} />
          <Line {...money} label="Por entrar" value={toNumber(data.income)} signed />
          <Line {...money} label="Pagos pendientes" hint="Recurrentes, cuotas y deudas" value={-toNumber(data.bills)} signed />
          <Line {...money} label="Ahorro por apartar" value={-toNumber(data.savings)} signed />
          {data.everyday != null ? (
            <Line
              {...money}
              label="Gasto del día a día"
              hint={`Tu promedio de los últimos 30 días${
                data.unusual_count === 0
                  ? ''
                  : data.unusual_count === 1
                    ? ', sin 1 compra excepcional'
                    : `, sin ${data.unusual_count} compras excepcionales`
              }`}
              value={-toNumber(data.everyday)}
              signed
            />
          ) : null}
          {closing != null ? (
            <Line {...money} label={`Al ${formatShortDate(data.month_end)}`} value={closing} strong />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function Line({
  label,
  hint,
  value,
  currency,
  masked,
  signed,
  strong,
}: {
  label: string;
  hint?: string;
  value: number;
  currency: string;
  masked: boolean;
  signed?: boolean;
  strong?: boolean;
}) {
  // Un renglón en cero no explica nada.
  if (signed && Math.abs(value) < 0.005) return null;
  return (
    <View className="flex-row items-start justify-between gap-3">
      <View className="min-w-0 flex-1">
        <Text className="text-text text-sm" style={strong ? { fontFamily: fonts.semibold } : undefined}>
          {label}
        </Text>
        {hint ? <Text className="text-text-muted text-xs">{hint}</Text> : null}
      </View>
      <Money
        value={value}
        currency={currency}
        signed={signed}
        masked={masked}
        tone={!signed && value < 0 ? 'expense' : 'default'}
        className={strong ? 'text-sm font-semibold' : 'text-sm'}
      />
    </View>
  );
}
