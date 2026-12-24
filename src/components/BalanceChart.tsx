import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { DailyPoint } from '@/api/types';
import { formatShortDate } from '@/lib/date';
import { toNumber } from '@/lib/money';
import { useColors } from '@/theme';

interface BalanceChartProps {
  days: DailyPoint[];
  /** El día que se resalta. */
  lowest: string;
  height?: number;
}

/** El saldo de cada día, con la línea de cero y el punto más bajo marcado. */
export function BalanceChart({ days, lowest, height = 120 }: BalanceChartProps) {
  const colors = useColors();
  const [width, setWidth] = useState(0);

  const geometry = useMemo(() => {
    if (width <= 0 || days.length < 2) return null;
    const values = days.map((d) => toNumber(d.balance));
    const min = Math.min(...values, 0);
    const span = Math.max(...values, 0) - min || 1;
    const pad = 8;
    const x = (i: number) => pad + (i / (days.length - 1)) * (width - pad * 2);
    const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
    const low = days.findIndex((d) => d.date === lowest);
    return {
      path: values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '),
      zero: y(0),
      low: low < 0 ? null : { x: x(low), y: y(values[low]), negative: values[low] < 0 },
    };
  }, [width, height, days, lowest]);

  return (
    <View className="gap-1" accessible={false} importantForAccessibility="no-hide-descendants">
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {geometry ? (
          <Svg width={width} height={height}>
            <Line x1={0} x2={width} y1={geometry.zero} y2={geometry.zero} stroke={colors.border} strokeWidth={1} />
            <Path
              d={geometry.path}
              stroke={colors.primary}
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {geometry.low ? (
              <Circle
                cx={geometry.low.x}
                cy={geometry.low.y}
                r={5}
                fill={geometry.low.negative ? colors.expense : colors.warning}
                stroke={colors.surface}
                strokeWidth={2}
              />
            ) : null}
          </Svg>
        ) : null}
      </View>
      {days.length > 1 ? (
        <View className="flex-row justify-between">
          <Text className="text-text-muted text-xs">Hoy</Text>
          <Text className="text-text-muted text-xs">{formatShortDate(days[days.length - 1].date)}</Text>
        </View>
      ) : null}
    </View>
  );
}
