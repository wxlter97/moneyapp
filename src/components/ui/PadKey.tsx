import { useRef, useState, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { haptics } from '@/lib/haptics';

interface PadKeyProps {
  label: string;
  onKey: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  pressedStyle: ViewStyle;
  children: ReactNode;
}

/**
 * Tecla de los teclados numéricos de la app (monto y PIN). Responde al apoyar
 * el dedo, como el teclado del sistema: esperando a que se levante, dos toques
 * rápidos se contaban como uno. `onPress` queda para lo que activa el botón sin
 * tocarlo (lector de pantalla, teclado físico).
 */
export function PadKey({ label, onKey, disabled, style, pressedStyle, children }: PadKeyProps) {
  const handled = useRef(false);
  // NativeWind descarta un `style` en forma de función en nativo: el estado va a mano.
  const [pressed, setPressed] = useState(false);

  function fire() {
    haptics.selection();
    onKey();
  }

  return (
    <Pressable
      disabled={disabled}
      unstable_pressDelay={0}
      onPressIn={() => {
        handled.current = true;
        setPressed(true);
        fire();
      }}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        if (handled.current) handled.current = false;
        else fire();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        { width: '33.333%', alignItems: 'center', justifyContent: 'center' },
        style,
        pressed ? pressedStyle : null,
      ]}
    >
      {children}
    </Pressable>
  );
}
