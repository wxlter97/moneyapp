import { useEffect } from 'react';
import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Icon } from '@/components/ui/Icon';
import { haptics } from '@/lib/haptics';
import { useColors } from '@/theme';
import { lighten } from '@/theme/accents';

/**
 * Botón redondo "+" para abrir el alta de transacción. En el teléfono vive al
 * lado de la barra de pestañas (flotando sobre la lista tapaba los montos); en
 * escritorio, `floating` lo deja en la esquina, donde no hay contenido.
 */
export function AddTransactionFab({ floating = false }: { floating?: boolean }) {
  const colors = useColors();
  const size = floating ? 58 : 56;
  const enter = useSharedValue(0);
  const press = useSharedValue(1);

  useEffect(() => {
    enter.value = withSpring(1, { damping: 11, stiffness: 140 });
  }, [enter]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: enter.value * press.value }],
  }));

  return (
    <Animated.View
      style={[
        floating ? { position: 'absolute', right: 24, bottom: 112 } : null,
        {
          // El radio también va acá: en la web, el `box-shadow` que generan
          // `shadowColor`/`shadowOffset`/etc. sigue el borde de ESTE nodo (el
          // que tiene el shadow), no el del hijo — sin esto se ve un halo
          // cuadrado (blanco en claro, negro en oscuro) detrás del círculo.
          borderRadius: size / 2,
          shadowColor: floating ? colors.primary : '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: floating ? 0.4 : 0.22,
          shadowRadius: 16,
          elevation: 8,
        },
        style,
      ]}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={() => {
          haptics.impact();
          router.push('/transaction/new');
        }}
        onPressIn={() => {
          press.value = withSpring(0.9, { damping: 14, stiffness: 320 });
        }}
        onPressOut={() => {
          press.value = withSpring(1, { damping: 14, stiffness: 320 });
        }}
        accessibilityRole="button"
        accessibilityLabel="Agregar transacción"
      >
        <LinearGradient
          colors={[lighten(colors.primary, 0.18), colors.primary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          // `overflow: hidden` es necesario en react-native-web: sin él el
          // degradado no se recorta al `borderRadius` y quedan las esquinas
          // cuadradas del fondo de la pantalla asomando (blancas en claro,
          // negras en oscuro).
          style={{
            height: size,
            width: size,
            borderRadius: size / 2,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="plus" size={26} color={colors.primaryFg} strokeWidth={2.4} />
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}
