import { useId } from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  Pressable,
  Text,
  View,
  type KeyboardTypeOptions,
} from 'react-native';

import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

const NUMERIC: KeyboardTypeOptions[] = ['number-pad', 'decimal-pad', 'numeric', 'phone-pad'];

/**
 * El teclado numérico de iOS no tiene tecla para cerrarlo: esto le agrega una
 * barra con «Listo». Devuelve el id para el `TextInput` y la barra a pintar al
 * lado; con cualquier otro teclado (o fuera de iOS) no hace nada.
 */
export function useKeyboardDone(keyboardType?: KeyboardTypeOptions) {
  const id = useId();
  const colors = useColors();
  if (Platform.OS !== 'ios' || !keyboardType || !NUMERIC.includes(keyboardType)) {
    return { inputAccessoryViewID: undefined, doneBar: null };
  }
  return {
    inputAccessoryViewID: id,
    doneBar: (
      <InputAccessoryView nativeID={id} backgroundColor={colors.surface}>
        <View
          style={{
            alignItems: 'flex-end',
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <Pressable
            onPress={() => Keyboard.dismiss()}
            accessibilityRole="button"
            style={{ paddingHorizontal: 20, paddingVertical: 12 }}
          >
            <Text style={{ fontFamily: fonts.semibold, fontSize: 16, color: colors.primary }}>Listo</Text>
          </Pressable>
        </View>
      </InputAccessoryView>
    ),
  };
}
