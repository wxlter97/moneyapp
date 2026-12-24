import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { PAYMENT_SHORTCUT_BASE64 } from './paymentShortcutFile';

/** Abre la hoja de compartir con el atajo ya armado, para agregarlo a Atajos. */
export async function sharePaymentShortcut() {
  // El nombre del archivo es el que queda en Atajos.
  const file = new File(Paths.cache, 'Registrar pago.shortcut');
  file.create({ overwrite: true });
  file.write(PAYMENT_SHORTCUT_BASE64, { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { UTI: 'com.apple.shortcut' });
}
