import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { clamp } from '@/lib/clamp';

interface DragListProps<T> {
  data: T[];
  keyExtractor: (item: T) => string;
  /** Contenido de la fila (sin el asa de arrastre, que la pone DragList). */
  renderItem: (item: T) => React.ReactNode;
  itemHeight: number;
  /** Nuevo orden de claves tras soltar. */
  onReorder: (orderedKeys: string[]) => void;
}

const SPRING = { damping: 22, stiffness: 220 };
const SETTLE_MS = 160;

/**
 * Lista reordenable por arrastre (asa ⠿ a la derecha). Sin FlatList: son
 * Views absolutas, así que compone dentro de un ScrollView. Pensada para
 * listas cortas (carteras, categorías).
 *
 * El orden que se ve al soltar es local (`order`), no el de `data` -- si
 * dependiera de que el padre reciba la respuesta del servidor y vuelva a
 * pasar `data` ya reordenado, la fila saltaría un instante a su posición
 * VIEJA (única que conoce en ese momento) antes de saltar a la nueva en
 * cuanto llegara esa respuesta. Acá se reordena al soltar, sin esperar a
 * nadie, y `onReorder` queda solo para persistirlo -- si esa persistencia
 * falla, el padre puede invalidar su query y `data` volverá a traer el
 * orden real, que el efecto de abajo adopta de vuelta.
 */
export function DragList<T>({
  data,
  keyExtractor,
  renderItem,
  itemHeight,
  onReorder,
}: DragListProps<T>) {
  const [order, setOrder] = useState(() => data.map(keyExtractor));
  const dragging = useRef(false);

  // Resincroniza si `data` cambia por fuera (primera carga, pull-to-refresh,
  // o un reorder que falló y el padre invalidó la query) -- pero nunca en
  // medio de un arrastre, para no pisar la animación de asentamiento.
  useEffect(() => {
    if (dragging.current) return;
    setOrder(data.map(keyExtractor));
  }, [data, keyExtractor]);

  const byKey = useMemo(() => {
    const m = new Map<string, T>();
    for (const item of data) m.set(keyExtractor(item), item);
    return m;
  }, [data, keyExtractor]);

  const items = useMemo(
    () => order.map((k) => byKey.get(k)).filter((item): item is T => item != null),
    [order, byKey],
  );
  const n = items.length;
  const active = useSharedValue(-1);
  const offsetY = useSharedValue(0);

  const setDragging = useCallback((value: boolean) => {
    dragging.current = value;
  }, []);

  // Suelta la fila recién cuando las demás ya tienen su índice nuevo: con el orden nuevo
  // y la fila todavía "activa" por su índice viejo, se movería otra en su lugar.
  useEffect(() => {
    active.set(-1);
    offsetY.set(0);
  }, [order, active, offsetY]);

  const commit = useCallback(
    (from: number, to: number) => {
      dragging.current = false;
      if (from === to) {
        active.set(-1);
        offsetY.set(0);
        return;
      }
      setOrder((prev) => {
        const keys = [...prev];
        const [moved] = keys.splice(from, 1);
        keys.splice(to, 0, moved);
        onReorder(keys);
        return keys;
      });
    },
    [onReorder, active, offsetY],
  );

  return (
    <View style={{ height: itemHeight * n }}>
      {items.map((item, index) => (
        <Row
          key={keyExtractor(item)}
          index={index}
          count={n}
          itemHeight={itemHeight}
          active={active}
          offsetY={offsetY}
          commit={commit}
          setDragging={setDragging}
        >
          {renderItem(item)}
        </Row>
      ))}
    </View>
  );
}

interface RowProps {
  index: number;
  count: number;
  itemHeight: number;
  active: ReturnType<typeof useSharedValue<number>>;
  offsetY: ReturnType<typeof useSharedValue<number>>;
  commit: (from: number, to: number) => void;
  setDragging: (value: boolean) => void;
  children: React.ReactNode;
}

function Row({ index, count, itemHeight, active, offsetY, commit, setDragging, children }: RowProps) {
  // Posición objetivo de la fila ACTIVA (la que se está arrastrando), a
  // partir de su propio índice de origen + el desplazamiento del gesto.
  const targetIndex = () => {
    'worklet';
    return clamp(
      Math.round((index * itemHeight + offsetY.value) / itemHeight),
      0,
      count - 1,
    );
  };
  // Misma cuenta, pero para una fila cualquiera dado el índice de origen de
  // la ACTIVA (`a`) -- las filas que no se arrastran necesitan saber a dónde
  // va la activa, no recalcularlo con su propio índice (eso hacía que el
  // resto de la lista no se corriera para abrir espacio mientras arrastrabas).
  const targetIndexFrom = (a: number) => {
    'worklet';
    return clamp(Math.round((a * itemHeight + offsetY.value) / itemHeight), 0, count - 1);
  };

  const style = useAnimatedStyle(() => {
    const a = active.value;
    if (a === index) {
      return {
        transform: [{ translateY: a * itemHeight + offsetY.value }],
        zIndex: 20,
        opacity: 0.95,
      };
    }
    let pos = index;
    if (a !== -1) {
      const t = targetIndexFrom(a);
      if (a < t && index > a && index <= t) pos = index - 1;
      else if (a > t && index < a && index >= t) pos = index + 1;
    }
    return {
      transform: [{ translateY: withSpring(pos * itemHeight, SPRING) }],
      zIndex: 1,
      opacity: 1,
    };
  });

  const pan = Gesture.Pan()
    .minDistance(2)
    .onStart(() => {
      active.set(index);
      runOnJS(setDragging)(true);
    })
    .onUpdate((e) => {
      offsetY.set(e.translationY);
    })
    .onEnd(() => {
      const to = targetIndex();
      // Termina de asentarse en el casillero final y recién ahí se aplica el orden.
      offsetY.set(withTiming((to - index) * itemHeight, { duration: SETTLE_MS }, () => {
        'worklet';
        runOnJS(commit)(index, to);
      }));
    })
    .onFinalize((_event, success) => {
      // Si terminó por `onEnd`, lo suelta `commit`. Sólo hace falta acá cuando se canceló
      // (p. ej. el ScrollView se adueñó del toque), o la fila quedaría flotando.
      if (!success) {
        runOnJS(setDragging)(false);
        active.set(-1);
        offsetY.set(0);
      }
    });

  return (
    <Animated.View
      style={[
        { position: 'absolute', left: 0, right: 0, height: itemHeight },
        style,
      ]}
    >
      <View className="flex-row items-center">
        <View className="flex-1">{children}</View>
        <GestureDetector gesture={pan}>
          <View
            className="h-10 w-10 items-center justify-center"
            accessibilityLabel="Arrastrar para reordenar"
          >
            <Text className="text-text-muted text-lg">⠿</Text>
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}
