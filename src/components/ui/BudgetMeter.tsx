import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { budgetState } from '@/lib/budgetState';
import { formatMoney } from '@/lib/money';
import { useColors } from '@/theme';
import { mono } from '@/theme/typography';
import { PROGRESS_STATE_INDEX } from './ProgressBar';

/**
 * Medidor de presupuesto -- identidad wxlter. (Fase 3, sep 2026). Reemplaza
 * el anillo de progreso de `budgets.tsx`: no es un adorno circular, es una
 * regla. La pista representa hasta `TRACK_SCALE` × el presupuesto, dejando
 * espacio visible al exceso: al pasarse, el relleno cruza el límite. El límite
 * (100%) se marca con un pin neutro -- con el acento se confundía con el relleno
 * si el acento era rojo o verde. El relleno es semántico: verde/ámbar bajo el
 * límite, rojo al pasarse -- misma lógica de 3 estados que `BudgetProgressRow`
 * (`budgetState`, compartida), sólo cambia cómo se dibuja. Sin presupuesto va en gris.
 */
const TRACK_SCALE = 1.3;
const LIMIT_POS = 100 / TRACK_SCALE; // ~76.9%

interface BudgetMeterProps {
  spent: number;
  budgeted: number;
  currency?: string;
  /** 'lg' para el total del período (con pin rotulado), 'sm' para filas de
   * categoría (pin sin rótulo, pista más fina). */
  size?: 'sm' | 'lg';
  /** Etiquetas $0 / presupuesto bajo la pista. Sólo tiene sentido en 'lg'. */
  showTicks?: boolean;
  /** 0..1: cuánto del período ya pasó (`periodPace`). Marca dónde iría un gasto parejo. */
  pace?: number;
}

export function BudgetMeter({
  spent,
  budgeted,
  currency = 'USD',
  size = 'lg',
  showTicks = false,
  pace,
}: BudgetMeterProps) {
  const colors = useColors();
  const { state, ratio, noBudget, complete } = budgetState(spent, budgeted);
  const trackHeight = size === 'sm' ? 8 : 14;
  const isLg = size === 'lg';

  const fillPct = noBudget ? 100 : Math.min(Math.max(ratio, 0), TRACK_SCALE) * (100 / TRACK_SCALE);

  // Pegada al límite no dice nada y se confunde con él.
  const showPace = pace != null && !noBudget && pace < 0.97;

  const width = useSharedValue(0);
  useEffect(() => {
    width.value = withTiming(fillPct, { duration: 500, easing: Easing.out(Easing.cubic) });
  }, [fillPct, width]);

  // El color también anima, no sólo el ancho -- mismo criterio y misma
  // escala 0/1/2 que `ProgressBar` (pedido de la auditoría de producto,
  // Fase 6: antes el relleno saltaba de golpe al cruzar 80%/100%).
  const stateIndex = useSharedValue(PROGRESS_STATE_INDEX[state]);
  useEffect(() => {
    stateIndex.value = withTiming(PROGRESS_STATE_INDEX[state], { duration: 350, easing: Easing.out(Easing.cubic) });
  }, [state, stateIndex]);
  const fillStyle = useAnimatedStyle(() => ({
    width: `${width.value}%`,
    height: '100%',
    backgroundColor: noBudget ? colors.textMuted : interpolateColor(stateIndex.value, [0, 1, 2], [colors.income, colors.warning, colors.expense]),
  }));

  const a11yLabel = noBudget
    ? `Sin presupuesto asignado, gastado ${formatMoney(spent, currency)}`
    : `${formatMoney(spent, currency)} de ${formatMoney(budgeted, currency)}, ${
        state === 'over' ? 'excedido' : complete ? 'completo' : state === 'warning' ? 'cerca del límite' : 'dentro del presupuesto'
      }`;

  return (
    <View accessible accessibilityLabel={a11yLabel} style={{ gap: 6 }}>
      <View
        style={{
          height: trackHeight,
          borderRadius: trackHeight / 2,
          backgroundColor: colors.surface2,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <View style={{ flex: 1, borderRadius: trackHeight / 2, overflow: 'hidden' }}>
          <Animated.View style={fillStyle} />
        </View>
        {showPace ? (
          <View
            testID="budget-pace-mark"
            style={{
              position: 'absolute',
              left: `${pace * LIMIT_POS}%`,
              top: 0,
              bottom: 0,
              width: 2,
              marginLeft: -1,
              backgroundColor: colors.text,
              opacity: 0.6,
            }}
          />
        ) : null}
        {!noBudget ? (
          <View
            style={{
              position: 'absolute',
              left: `${LIMIT_POS}%`,
              top: -trackHeight * 0.4,
              bottom: -trackHeight * 0.4,
              width: 2,
              marginLeft: -1,
              backgroundColor: colors.text,
            }}
          >
            {isLg ? (
              // Ancho propio: el pin mide 2px y en nativo el texto se ajustaba a eso.
              <View style={{ position: 'absolute', top: -17, left: -29, width: 60, alignItems: 'center' }}>
                <View style={{ backgroundColor: colors.text, borderRadius: 2, paddingHorizontal: 3, paddingVertical: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: mono.semibold, fontSize: 8.5, letterSpacing: 0.4, color: colors.bg }}>
                    LÍMITE
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {noBudget && isLg ? (
        <Text style={{ fontFamily: mono.semibold, fontSize: 9.5, letterSpacing: 0.4, color: colors.textMuted }}>
          SIN PRESUPUESTO
        </Text>
      ) : null}

      {showTicks && !noBudget ? (
        <View>
          <Text style={{ fontFamily: mono.regular, fontSize: 10, color: colors.textMuted }}>
            {formatMoney(0, currency)}
          </Text>
          {/* Centrado bajo el pin del límite, no en el extremo de la pista. */}
          <Text
            numberOfLines={1}
            style={{
              position: 'absolute',
              left: `${2 * LIMIT_POS - 100}%`,
              right: 0,
              textAlign: 'center',
              fontFamily: mono.regular,
              fontSize: 10,
              color: colors.textMuted,
            }}
          >
            {formatMoney(budgeted, currency)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
