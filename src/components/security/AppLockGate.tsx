import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Keyboard, Platform, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { LockScreen } from './LockScreen';
import { isBiometricAvailable } from '@/lib/security/biometrics';
import { useSecurityStore } from '@/store/security';

/** En iOS las hojas modales nativas se dibujan por encima del árbol de React: sin
 * esto, una abierta quedaba a la vista (y usable) sobre el bloqueo. */
function OnTop({ children }: { children: ReactNode }) {
  return Platform.OS === 'ios' ? <FullWindowOverlay>{children}</FullWindowOverlay> : children;
}

/**
 * Envuelve el contenido autenticado y lo tapa con `LockScreen` cuando hace
 * falta. El padre (`(app)/_layout.tsx`) ya garantiza que el store de
 * seguridad esté hidratado antes de montar esto, así el estado inicial de
 * `locked` puede leerse directo del store sin arriesgar un flash de
 * contenido sin bloquear mientras carga.
 *
 * Se bloquea al pasar a segundo plano. `inactive` (selector de apps, un permiso
 * del sistema, el propio Face ID) sólo tapa el contenido mientras dura.
 */
export function AppLockGate({ children }: { children: ReactNode }) {
  const enabled = useSecurityStore((s) => s.enabled);
  const [locked, setLocked] = useState(enabled);
  const [covered, setCovered] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  // Los avisos (snackbar) también flotan sobre todo: no deben verse con la app bloqueada.
  useEffect(() => {
    useSecurityStore.setState({ locked: locked || covered });
    return () => {
      useSecurityStore.setState({ locked: false });
    };
  }, [locked, covered]);

  useEffect(() => {
    isBiometricAvailable().then(setBiometricAvailable);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const on = useSecurityStore.getState().enabled;
      setCovered(on && next !== 'active');
      // Face ID se puede activar o quitar en Ajustes con la app abierta.
      if (on && next === 'active') void isBiometricAvailable().then(setBiometricAvailable);
      if (on && next === 'background') {
        Keyboard.dismiss();
        setLocked(true);
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {locked ? (
        <OnTop>
          <LockScreen biometricAvailable={biometricAvailable} onUnlock={() => setLocked(false)} />
        </OnTop>
      ) : covered ? (
        <OnTop>
          <View testID="privacy-cover" className="bg-bg absolute inset-0 z-50" />
        </OnTop>
      ) : null}
    </View>
  );
}
