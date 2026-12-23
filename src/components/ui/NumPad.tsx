import { Text, View } from 'react-native';

import { useColors } from '@/theme';
import { Icon } from './Icon';
import { PadKey } from './PadKey';

interface NumPadProps {
  /** Recibe cómo cambia el monto (string decimal, "25.50") a partir del
   * anterior -- pasale directo el `set` del estado. Así dos toques seguidos no
   * se pisan aunque la pantalla no se haya vuelto a pintar entre uno y otro. */
  onChange: (update: (prev: string) => string) => void;
}

const MAX_DIGITS = 11;

type Key = { label: string; kind: 'digit' | 'double' | 'back' };

const KEYS: Key[] = [
  { label: '1', kind: 'digit' },
  { label: '2', kind: 'digit' },
  { label: '3', kind: 'digit' },
  { label: '4', kind: 'digit' },
  { label: '5', kind: 'digit' },
  { label: '6', kind: 'digit' },
  { label: '7', kind: 'digit' },
  { label: '8', kind: 'digit' },
  { label: '9', kind: 'digit' },
  { label: '00', kind: 'double' },
  { label: '0', kind: 'digit' },
  { label: '⌫', kind: 'back' },
];

function currentDigits(value: string): string {
  const cents = Math.round(Number(value.replace(',', '.')) * 100);
  return Number.isFinite(cents) && cents > 0 ? String(cents) : '';
}

export function applyKey(value: string, key: Key): string {
  let digits = currentDigits(value);
  if (key.kind === 'back') digits = digits.slice(0, -1);
  else digits = (digits + key.label).slice(0, MAX_DIGITS);
  return ((digits ? parseInt(digits, 10) : 0) / 100).toFixed(2);
}

/**
 * Teclado numérico estilo cajero: los dígitos se acumulan desde los centavos
 * (igual que `AmountInput`), sin abrir el teclado del sistema.
 */
export function NumPad({ onChange }: NumPadProps) {
  const colors = useColors();

  return (
    <View className="flex-row flex-wrap border-t border-border bg-surface">
      {KEYS.map((key) => (
        <PadKey
          key={key.label}
          label={key.kind === 'back' ? 'Borrar' : key.label}
          onKey={() => onChange((prev) => applyKey(prev, key))}
          style={{ paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}
          pressedStyle={{ backgroundColor: colors.surface2 }}
        >
          {key.kind === 'back' ? (
            <Icon name="backspace" size={22} color={colors.text} />
          ) : (
            <Text className="text-text text-2xl font-semibold">{key.label}</Text>
          )}
        </PadKey>
      ))}
    </View>
  );
}
