import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native';

import { PinDots } from './PinDots';
import { PinPad } from './PinPad';
import { Icon } from '@/components/ui/Icon';
import { haptics } from '@/lib/haptics';
import { authenticateWithBiometrics } from '@/lib/security/biometrics';
import { PIN_LENGTH, pinStore } from '@/lib/security/pin';
import { useAuthStore } from '@/store/auth';
import { useSecurityStore } from '@/store/security';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

interface LockScreenProps {
  onUnlock: () => void;
  biometricAvailable: boolean;
}

/** "45 s" / "2:05 min". */
function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min`;
}

/**
 * Overlay de pantalla completa que tapa TODO el contenido de la app hasta
 * que se verifica Face ID/Touch ID o el PIN. `AppLockGate` decide cuándo
 * montarla (background→foreground, arranque en frío); acá sólo importa
 * cómo se sale de ella.
 */
export function LockScreen({ onUnlock, biometricAvailable }: LockScreenProps) {
  const colors = useColors();
  const biometricEnabled = useSecurityStore((s) => s.biometricEnabled);
  const signOut = useAuthStore((s) => s.signOut);

  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checkingBiometric, setCheckingBiometric] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // El padre pasa una función nueva en cada render; no debe volver a pedir Face ID.
  const unlock = useRef(onUnlock);
  useEffect(() => {
    unlock.current = onUnlock;
  });

  const tryBiometric = useCallback(async () => {
    setCheckingBiometric(true);
    setError(null);
    const ok = await authenticateWithBiometrics();
    setCheckingBiometric(false);
    if (ok) {
      void pinStore.clearFails();
      unlock.current();
    }
  }, []);

  // Pide Face ID solo, una vez por cada vuelta a la app. iOS lo rechaza si la app
  // todavía no está activa, y la pantalla se monta justo al salir de ella.
  const asked = useRef(false);
  useEffect(() => {
    function ask() {
      if (asked.current || AppState.currentState !== 'active') return;
      if (!biometricAvailable || !biometricEnabled) return;
      asked.current = true;
      void tryBiometric();
    }
    ask();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') asked.current = false;
      else if (next === 'active') ask();
    });
    return () => sub.remove();
  }, [biometricAvailable, biometricEnabled, tryBiometric]);

  // En una ref y no sólo en el estado: dos toques seguidos llegan antes de que
  // se vuelva a pintar, y el segundo pisaba al primero.
  const typed = useRef('');
  function setTyped(next: string) {
    typed.current = next;
    setPin(next);
  }

  // Tras varios PIN incorrectos seguidos hay que esperar.
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const waitSeconds = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  useEffect(() => {
    void pinStore.getFails().then(({ until }) => {
      setNow(Date.now());
      setWaitUntil(until);
    });
  }, []);
  const waiting = waitSeconds > 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waiting]);

  async function onDigit(d: string) {
    if (waiting || typed.current.length >= PIN_LENGTH) return;
    const next = typed.current + d;
    setTyped(next);
    setError(null);
    if (next.length < PIN_LENGTH) return;
    if (await pinStore.verifyPin(next)) {
      await pinStore.clearFails();
      onUnlock();
      return;
    }
    haptics.error();
    const { until } = await pinStore.addFail();
    setNow(Date.now());
    setWaitUntil(until);
    setError('PIN incorrecto');
    setTyped('');
  }

  function onBackspace() {
    if (typed.current.length >= PIN_LENGTH) return; // ya se está verificando
    setTyped(typed.current.slice(0, -1));
    setError(null);
  }

  async function onForgotPin() {
    setSigningOut(true);
    // No hay forma de "recuperar" un PIN local: la salida honesta es pedir
    // de nuevo la contraseña real de la cuenta y arrancar de cero el
    // bloqueo (no se pierde ningún dato, sólo esta conveniencia local).
    await pinStore.clearPin();
    useSecurityStore.getState().setEnabled(false);
    await signOut().catch(() => {});
  }

  return (
    <View className="bg-bg absolute inset-0 z-50 items-center justify-center gap-8 px-8">
      <View className="items-center gap-2">
        <View className="bg-surface-2 h-16 w-16 items-center justify-center rounded-full">
          <Icon name="lock" size={26} color={colors.text} />
        </View>
        <Text className="text-text text-lg" style={{ fontFamily: fonts.bold }}>
          porksupuesto bloqueado
        </Text>
      </View>

      {checkingBiometric ? (
        <View className="items-center gap-3">
          <ActivityIndicator color={colors.textMuted} />
          <Text className="text-text-muted text-sm">Verificando Face ID…</Text>
        </View>
      ) : (
        <>
          <View className="items-center gap-4">
            <PinDots length={PIN_LENGTH} filled={pin.length} />
            <Text className="text-expense h-4 text-xs">
              {waiting ? `Demasiados intentos. Probá en ${formatWait(waitSeconds)}.` : (error ?? '')}
            </Text>
          </View>

          <PinPad onDigit={onDigit} onBackspace={onBackspace} disabled={waiting} />

          {biometricAvailable && biometricEnabled ? (
            <Pressable onPress={tryBiometric} accessibilityRole="button" className="py-1 active:opacity-60">
              <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
                Reintentar Face ID
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onForgotPin}
            disabled={signingOut}
            accessibilityRole="button"
            className="py-1 active:opacity-60"
          >
            <Text className="text-text-muted text-xs">
              {signingOut ? 'Cerrando sesión…' : '¿Olvidaste el PIN? Cerrar sesión'}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
