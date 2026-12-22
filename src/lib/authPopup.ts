import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/** Lo que Google agrega al volver: `#state=…&id_token=…`, o `#error=…` si se canceló. */
const AUTH_RESPONSE = /[#&](?:id_token|error)=/;

/**
 * Termina el login con Google en la web. Google devuelve la ventana emergente a la
 * raíz del sitio, así que esto tiene que correr al arrancar la app (`app/_layout.tsx`)
 * y no sólo donde está el botón: si no, la ventana se queda mostrando la portada y la
 * pantalla que la abrió nunca se entera.
 *
 * Sólo actúa si la URL trae una respuesta de Google: en una visita normal a la portada
 * no hay nada que terminar.
 */
export function completeAuthPopup(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (!AUTH_RESPONSE.test(window.location.hash)) return;
  try {
    WebBrowser.maybeCompleteAuthSession();
  } catch (err) {
    // Corre antes de montar la app: un fallo acá la dejaría en blanco.
    console.warn('[auth] No se pudo terminar el login con Google:', err);
  }
}
