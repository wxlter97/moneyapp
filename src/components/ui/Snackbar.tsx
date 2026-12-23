import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { GlassSurface } from './GlassSurface';
import { haptics } from '@/lib/haptics';
import { useSecurityStore } from '@/store/security';
import { useSnackbarStore } from '@/store/snackbar';
import { fonts } from '@/theme/typography';

/** Lo que tarda en desvanecerse antes de desmontarse. */
const FADE_MS = 180;

/**
 * Host único, montado una vez en la raíz. Flota sobre todo (incluida la
 * barra de tabs) con espacio suficiente para no taparla — el mismo margen
 * inferior generoso que usa el FAB de "Agregar movimiento".
 *
 * En iOS va en un `FullWindowOverlay`: las hojas modales nativas se dibujan
 * por encima del árbol de React y tapaban el aviso (con su «Deshacer»). Se
 * monta sólo mientras hay algo que mostrar, para quedar arriba de la hoja que
 * esté abierta en ese momento.
 */
export function SnackbarHost() {
  const visible = useSnackbarStore((s) => s.visible);
  const locked = useSecurityStore((s) => s.locked);
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => setMounted(false), FADE_MS + 60);
    return () => clearTimeout(t);
  }, [visible]);

  if (!mounted || locked) return null;
  return Platform.OS === 'ios' ? (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
      <SnackbarCard />
    </FullWindowOverlay>
  ) : (
    <SnackbarCard />
  );
}

function SnackbarCard() {
  const insets = useSafeAreaInsets();
  const visible = useSnackbarStore((s) => s.visible);
  const message = useSnackbarStore((s) => s.message);
  const actionLabel = useSnackbarStore((s) => s.actionLabel);
  const onAction = useSnackbarStore((s) => s.onAction);
  const hide = useSnackbarStore((s) => s.hide);

  const opacity = useSharedValue(0);
  const shift = useSharedValue(24);
  useEffect(() => {
    opacity.set(withTiming(visible ? 1 : 0, { duration: FADE_MS }));
    shift.set(withSpring(visible ? 0 : 24, { damping: 18, stiffness: 260 }));
  }, [visible, opacity, shift]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: shift.value }],
  }));

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        {
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: insets.bottom + 108,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.2,
          shadowRadius: 18,
          elevation: 8,
        },
        style,
      ]}
    >
      <GlassSurface radius={18}>
        <View className="flex-row items-center gap-3 px-4 py-3">
          <Text className="text-text flex-1 text-sm" numberOfLines={2}>
            {message}
          </Text>
          {actionLabel ? (
            <Pressable
              onPress={() => {
                haptics.tap();
                onAction?.();
                hide();
              }}
              accessibilityRole="button"
              className="active:opacity-60"
            >
              <Text className="text-primary text-sm" style={{ fontFamily: fonts.bold }}>
                {actionLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </GlassSurface>
    </Animated.View>
  );
}
