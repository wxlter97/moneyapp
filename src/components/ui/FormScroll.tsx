import { Platform, ScrollView, type ScrollViewProps } from 'react-native';

/**
 * `ScrollView` para pantallas con campos de texto. En iOS deja lugar para el
 * teclado y trae a la vista el campo que se está escribiendo: lo resuelve el
 * propio sistema, así que funciona igual dentro de una hoja modal (donde
 * `KeyboardAvoidingView` calcula mal, porque no sabe que la hoja no empieza
 * arriba de la pantalla). Arrastrar hacia abajo esconde el teclado.
 */
export function FormScroll(props: ScrollViewProps) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
      automaticallyAdjustKeyboardInsets
      {...props}
    />
  );
}
