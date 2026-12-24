import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import type { Category, Transaction, Wallet } from '@/api/types';
import { CategoryAvatar } from '@/components/ui/CategoryAvatar';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { walletLabel } from '@/api/queries/lookups';
import { haptics } from '@/lib/haptics';
import { formatMoney, formatNumber } from '@/lib/money';
import { signedAmount } from '@/lib/transactions';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

interface TransactionRowProps {
  txn: Transaction;
  category?: Category;
  wallet?: Wallet;
  toWallet?: Wallet;
  onPress?: () => void;
  /** Si se pasa, la fila se puede arrastrar hacia la izquierda para borrar. */
  onSwipeDelete?: () => void;
  /** Cartera "desde la que se mira" esta fila (p. ej. el historial de una
   * cartera puntual). Solo cambia algo en una transferencia: si esta cartera
   * es la que recibe, el importe se muestra en positivo (entra plata) en vez
   * de en negativo como si la estuviera mandando. Sin esto, se asume que
   * toda transferencia sale (comportamiento de siempre, para listas que no
   * están ancladas a una cartera puntual). */
  perspectiveWalletId?: string;
  /** Saldo de `perspectiveWalletId` justo después de esta transacción --
   * sólo tiene sentido en el historial de una cartera puntual (ver
   * `balanceAfterEach`), así que se omite en listas que mezclan carteras. */
  balanceAfter?: number;
}

const SOURCE_LABEL: Record<Transaction['source'], string | null> = {
  manual: null,
  email_import: 'correo',
  recurring: 'recurrente',
  installment: 'cuota',
  quick_add: 'atajo',
  excel_import: 'excel',
  refund: 'reembolso',
};

/**
 * Fila de movimiento: avatar neutro (el color de la categoría queda como un
 * punto discreto, no llenando el círculo) + título/subtítulo + importe.
 * Deslizable a la izquierda para borrar cuando se pasa `onSwipeDelete`.
 */
export function TransactionRow({
  txn,
  category,
  wallet,
  toWallet,
  onPress: onPressRow,
  onSwipeDelete: onSwipeRow,
  perspectiveWalletId,
  balanceAfter,
}: TransactionRowProps) {
  // El servidor todavía no lo tiene: no hay detalle que abrir ni qué borrar allá.
  const onPress = txn.unsent ? () => router.push('/pending') : onPressRow;
  const onSwipeDelete = txn.unsent ? undefined : onSwipeRow;
  const colors = useColors();
  // La moneda del workspace no se repite en cada fila: "(USD 31.12)" a 20pt
  // le comía medio ancho al título y a la cartera. Sólo se muestra el código
  // cuando el movimiento está en OTRA moneda -- ahí sí es información.
  const baseCurrency = useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.base_currency,
  );
  const hideCurrency = !!baseCurrency && txn.currency === baseCurrency;
  // Dentro de una hoja modal, iOS no cancela el toque cuando empieza el
  // deslizamiento: sin esto, soltar la fila abría además «Editar».
  const swiping = useRef(false);
  const press = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));

  const isTransfer = txn.type === 'transfer';
  const isIncome = txn.type === 'income';
  // Apartar dinero no es gastarlo: sin rojo, aunque se haya registrado como gasto.
  const isSaving = txn.savings_flow === 'in';
  const badge = SOURCE_LABEL[txn.source];

  const signed = signedAmount(txn, perspectiveWalletId);

  // El alias va primero: el tipo ya se lee por el color del monto y el
  // ícono, pero una lista de "Transferencia", "Transferencia"... no dice
  // cuál es cuál. "Transferencia" queda sólo como respaldo sin alias.
  const title = isTransfer
    ? txn.description || 'Transferencia'
    : txn.description || category?.name || 'Sin descripción';

  const subtitle = isTransfer
    ? `${walletLabel(wallet)} → ${walletLabel(toWallet)}`
    : `${category?.name ?? '—'} · ${walletLabel(wallet)}`;

  const glyph = category?.icon;
  const dotColor = isTransfer ? undefined : category?.color;
  // Un solo ícono junto al título, no dos: "dividida" (por categoría o entre
  // personas) importa más para leer el monto que "tiene recibo", así que
  // gana si varias son ciertas -- entre esto y la pill de abajo (reembolso,
  // presupuesto u origen) quedan como máximo dos señales visibles por fila.
  // Dos conceptos DISTINTOS con el mismo ícono confundía (HALLAZGO: "no
  // queda claro en la transacción cómo funciona") -- `split_group` reparte
  // el MONTO entre categorías (ver `TransactionViewSet.split`), `shares`
  // reparte quién LE DEBE a quién sin tocar el monto (`split_people`);
  // `users` es el mismo ícono que ya usa "Personas" en Herramientas.
  // `shares` puede venir ausente si el cliente ya se actualizó pero el
  // backend todavía no (o viceversa) -- optional chaining para no romper
  // toda la lista de transacciones por un campo nuevo.
  const metaIcon = txn.split_group
    ? 'split'
    : (txn.shares?.length ?? 0) > 0
      ? 'users'
      : txn.has_receipt
        ? 'camera'
        : null;

  // Nombre accesible explícito: sin esto, un lector de pantalla anuncia el
  // botón de la fila sin texto (ver auditoría de accesibilidad — cada fila
  // sonaba igual, solo se distinguía el botón "Eliminar movimiento" anidado).
  const amountLabel = formatMoney(Math.abs(signed), txn.currency);
  const outOfBudget = txn.type === 'expense' && !txn.counts_toward_budget;
  const a11yLabel = [
    isTransfer ? 'Transferencia' : isSaving ? 'Ahorro' : isIncome ? 'Ingreso' : 'Gasto',
    isTransfer
      ? [txn.description, `${walletLabel(wallet)} a ${walletLabel(toWallet)}`].filter(Boolean).join(', ')
      : `${title}, ${walletLabel(wallet)}`,
    amountLabel,
    txn.split_group
      ? 'dividida entre categorías'
      : (txn.shares?.length ?? 0) > 0
        ? 'dividida entre personas'
        : null,
    txn.unsent ? 'sin enviar' : txn.is_refunded ? 'reembolsado' : txn.is_refundable ? 'reembolsable' : outOfBudget ? 'fuera de presupuesto' : txn.category_guessed ? 'categoría automática' : badge,
  ]
    .filter(Boolean)
    .join(', ');

  const row = (
    // `className` no se resuelve en `Animated.View` de reanimated: el fondo
    // (necesario para tapar la acción roja mientras no se desliza) va inline.
    // Debe ser el mismo tono que la card contenedora (`colors.surface`), no el
    // del fondo de pantalla (`colors.bg`) — si no, cada fila se ve como un
    // recuadro de otro tono flotando dentro de la card.
    <Animated.View style={[pressStyle, { backgroundColor: colors.surface }]}>
      <Pressable
        onPress={() => {
          if (!swiping.current) onPress?.();
        }}
        disabled={!onPress}
        onPressIn={() => {
          swiping.current = false;
          if (!onPress) return;
          press.set(withSpring(0.98, { damping: 16, stiffness: 320 }));
        }}
        onPressOut={() => {
          press.set(withSpring(1, { damping: 16, stiffness: 320 }));
        }}
        className="flex-row items-center gap-3 py-3"
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress ? a11yLabel : undefined}
      >
        <CategoryAvatar
          icon={glyph}
          color={dotColor}
          fallbackIcon={isTransfer ? 'swap' : isIncome ? 'arrow-up-right' : 'tag'}
          size={40}
        />

        <View className="flex-1">
          <View className="flex-row items-center gap-1">
            <Text
              className="text-text shrink text-base"
              style={{ fontFamily: fonts.semibold }}
              numberOfLines={1}
            >
              {title}
            </Text>
            {metaIcon ? <Icon name={metaIcon} size={11} color={colors.textMuted} /> : null}
          </View>
          <Text className="text-text-muted mt-0.5 text-xs" numberOfLines={1}>
            {subtitle}
          </Text>
        </View>

        <View className="shrink-0 items-end gap-1" style={{ maxWidth: '45%' }}>
          <Money
            value={signed}
            currency={txn.currency}
            hideCurrency={hideCurrency}
            parens
            tone={isTransfer || isSaving ? 'muted' : isIncome ? 'income' : 'expense'}
            className="font-semibold"
            style={{ fontSize: 20, lineHeight: 24 }}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          />
          {balanceAfter != null ? (
            <Text className="text-text-muted text-[11px]" numberOfLines={1}>
              Saldo: {hideCurrency ? formatNumber(balanceAfter) : formatMoney(balanceAfter, txn.currency)}
            </Text>
          ) : null}
          {txn.unsent ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-warning text-[10px] uppercase tracking-wide">sin enviar</Text>
            </View>
          ) : txn.is_refundable && !txn.is_refunded ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-warning text-[10px] uppercase tracking-wide">reembolsable</Text>
            </View>
          ) : txn.is_refunded ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-income text-[10px] uppercase tracking-wide">reembolsado</Text>
            </View>
          ) : isSaving ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-income text-[10px] uppercase tracking-wide">ahorro</Text>
            </View>
          ) : txn.type === 'expense' && !txn.counts_toward_budget ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-warning text-[10px] uppercase tracking-wide">s/pres.</Text>
            </View>
          ) : txn.category_guessed ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-warning text-[10px] uppercase tracking-wide">automático</Text>
            </View>
          ) : badge ? (
            <View className="rounded-full bg-surface-2 px-2 py-0.5">
              <Text className="text-text-muted text-[10px] uppercase tracking-wide">{badge}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );

  if (!onSwipeDelete) return row;

  return (
    <Swipeable
      friction={2}
      rightThreshold={44}
      overshootFriction={8}
      onSwipeableOpenStartDrag={() => {
        swiping.current = true;
      }}
      onSwipeableCloseStartDrag={() => {
        swiping.current = true;
      }}
      renderRightActions={(progress) => (
        <SwipeDeleteAction progress={progress} onPress={onSwipeDelete} />
      )}
    >
      {row}
    </Swipeable>
  );
}

function SwipeDeleteAction({
  progress,
  onPress,
}: {
  progress: SharedValue<number>;
  onPress: () => void;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(progress.value, [0, 1], [0.5, 1], Extrapolation.CLAMP) },
    ],
    opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <View className="w-20 items-center justify-center">
      <Pressable
        onPress={() => {
          haptics.warning();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel="Eliminar movimiento"
        className="h-full w-full items-center justify-center"
      >
        {/* `className` no se resuelve en `Animated.View` de reanimated: el look
            va en una View normal adentro, el `Animated.View` sólo anima scale/opacity. */}
        <Animated.View style={style}>
          <View className="h-11 w-11 items-center justify-center rounded-full bg-expense">
            <Icon name="trash" size={18} color="#FFFFFF" />
          </View>
        </Animated.View>
      </Pressable>
    </View>
  );
}
