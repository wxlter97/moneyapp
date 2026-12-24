import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Switch, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';

import { useNotificationPreferences, useUpdateNotificationPreferences } from '@/api/queries';
import { errorMessage } from '@/api/errors';
import { ProFeatureGate } from '@/components/ProFeatureGate';
import { FormScroll } from '@/components/ui/FormScroll';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { pushDevices } from '@/api/resources';
import {
  disablePush,
  explainPushFailure,
  getPushStatus,
  revalidatePush,
  type PushStatus,
} from '@/lib/notifications';
import { haptics } from '@/lib/haptics';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/**
 * Cuerpo de "Notificaciones", en `src/screens/` (no en `src/app/`) para
 * que `app/(app)/notifications.tsx` pueda cargarlo con `lazy()` sin que
 * Expo Router también lo registre como su propia ruta.
 *
 * Herramientas → Notificaciones: qué recordatorios push mandar (recurrentes
 * y cuotas por vencer, presupuesto por agotarse) y el estado del permiso del
 * sistema. El registro del dispositivo en sí pasa solo al iniciar sesión
 * (ver `(app)/_layout.tsx`); acá sólo hace falta si el usuario había dicho
 * que no antes y cambia de opinión. Función de Plus (ver
 * ECONOMIA-POR-PLAN.md) desde el 22-sep-2026 -- los 5 recordatorios que
 * configura acá son justo los que `apps.notifications.services._notify`
 * deja de mandar sin la feature.
 */
export default function NotificationsScreen() {
  const colors = useColors();
  const prefsQ = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState<'revalidate' | 'disable' | 'test' | null>(null);
  const [deviceMessage, setDeviceMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // iOS/Android no dejan volver a pedir el permiso una vez que el usuario ya
  // dijo que no: `requestPermissionsAsync` simplemente no hace nada. Sin
  // esto, tocar "Activar avisos" en ese caso parecía no hacer nada.
  const [needsSystemSettings, setNeedsSystemSettings] = useState(false);

  async function refreshStatus() {
    setStatus(await getPushStatus());
  }

  // Estado inicial: una vez al abrir. Si la pantalla se cierra antes de que
  // responda, no se escribe estado en una pantalla desmontada.
  useEffect(() => {
    let cancelled = false;
    void getPushStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Vuelve a registrar este dispositivo desde cero (y los enciende si estaban
   * apagados): lo que hay que hacer cuando los avisos dejaron de llegar. */
  async function onRevalidate() {
    setBusy('revalidate');
    setNeedsSystemSettings(false);
    setDeviceMessage(null);
    try {
      const device = await revalidatePush();
      if (device) {
        haptics.success();
        setDeviceMessage('Listo: este dispositivo quedó registrado de nuevo.');
      } else {
        // Si seguimos sin permiso después de pedirlo, es porque el sistema
        // ya no vuelve a preguntar (el usuario dijo que no antes): hay que
        // ir a Ajustes a mano.
        const settings = await Notifications.getPermissionsAsync().catch(() => null);
        if (settings && !settings.granted && !settings.canAskAgain) setNeedsSystemSettings(true);
        setDeviceMessage(await explainPushFailure());
      }
    } catch (err) {
      haptics.error();
      setDeviceMessage(errorMessage(err, 'No se pudo registrar este dispositivo.'));
    } finally {
      setBusy(null);
      refreshStatus();
    }
  }

  async function onDisable() {
    setBusy('disable');
    setDeviceMessage(null);
    try {
      await disablePush();
      haptics.selection();
      setDeviceMessage('Avisos apagados en este dispositivo.');
    } finally {
      setBusy(null);
      refreshStatus();
    }
  }

  /** Manda un aviso real a todos los dispositivos de la cuenta y cuenta qué pasó:
   * separa "el servidor no pudo enviarlo" de "salió bien" (si aun así no se ve,
   * el problema está en este dispositivo: revalidar). */
  async function onTest() {
    setBusy('test');
    setDeviceMessage(null);
    try {
      const { devices, results } = await pushDevices.test();
      if (devices === 0) {
        setDeviceMessage('La cuenta no tiene ningún dispositivo registrado: usá "Revalidar".');
      } else {
        const failed = results.filter((r) => !r.ok);
        setDeviceMessage(
          failed.length === 0
            ? `Enviado a ${devices} dispositivo(s). Si no te llega, usá "Revalidar".`
            : failed.map((r) => r.detail).join(' · '),
        );
      }
    } catch (err) {
      setDeviceMessage(errorMessage(err, 'No se pudo enviar el aviso de prueba.'));
    } finally {
      setBusy(null);
      refreshStatus();
    }
  }

  async function onToggle(
    field:
      | 'remind_recurring'
      | 'remind_installments'
      | 'warn_budget'
      | 'remind_low_balance'
      | 'warn_statement_due'
      | 'warn_insights'
      | 'warn_monthly_summary'
      | 'warn_statement_cutoff'
      | 'warn_weekly_summary'
      | 'warn_imports_stopped'
      | 'push_imports',
    value: boolean,
  ) {
    setSaveError(null);
    try {
      await update.mutateAsync({ [field]: value });
    } catch (err) {
      haptics.error();
      setSaveError(errorMessage(err, 'No se pudo guardar.'));
    }
  }

  async function onThresholdChange(next: number) {
    const clamped = Math.min(100, Math.max(50, next));
    setSaveError(null);
    try {
      await update.mutateAsync({ budget_threshold_pct: clamped });
      haptics.selection();
    } catch (err) {
      haptics.error();
      setSaveError(errorMessage(err, 'No se pudo guardar.'));
    }
  }

  async function onStatementDaysChange(next: number) {
    const clamped = Math.min(14, Math.max(1, next));
    setSaveError(null);
    try {
      await update.mutateAsync({ statement_due_days_before: clamped });
      haptics.selection();
    } catch (err) {
      haptics.error();
      setSaveError(errorMessage(err, 'No se pudo guardar.'));
    }
  }

  const prefs = prefsQ.data;

  return (
    <ProFeatureGate feature="notifications">

      <FormScroll contentContainerClassName="gap-4 py-2">
        <DeviceCard
          status={status}
          busy={busy}
          message={deviceMessage}
          needsSystemSettings={needsSystemSettings}
          onRevalidate={onRevalidate}
          onDisable={onDisable}
          onTest={onTest}
        />

        {prefsQ.isLoading ? (
          <LoadingState />
        ) : prefsQ.isLoadingError ? (
          <ErrorState error={prefsQ.error} onRetry={prefsQ.refetch} />
        ) : prefs ? (
          <>
            <Card title="Qué avisar">
              <ToggleRow
                title="Correos del banco"
                hint="Cuando llega una compra, se registra sola o no se pudo leer. Apagado, igual queda en la campanita."
                value={prefs.push_imports ?? true}
                onChange={(v) => onToggle('push_imports', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Gastos recurrentes"
                hint="Un día antes de que venza."
                value={prefs.remind_recurring}
                onChange={(v) => onToggle('remind_recurring', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Cuotas de compras a plazo"
                hint="Un día antes de que venza."
                value={prefs.remind_installments}
                onChange={(v) => onToggle('remind_installments', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Presupuesto por agotarse"
                hint="Cuando una categoría cruza el umbral de abajo."
                value={prefs.warn_budget}
                onChange={(v) => onToggle('warn_budget', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Saldo bajo"
                hint="Cuando una cartera cae por debajo de su umbral (se fija al editarla)."
                value={prefs.remind_low_balance}
                onChange={(v) => onToggle('remind_low_balance', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Fecha límite de pago de tarjeta"
                hint="El día del corte, antes de la fecha límite, ese mismo día y si se venció sin el mínimo. Si ya pagaste, no avisa."
                value={prefs.warn_statement_due}
                onChange={(v) => onToggle('warn_statement_due', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Corte de tarjeta cerca"
                hint="Dos días antes del corte: lo que compres después entra al estado siguiente."
                value={prefs.warn_statement_cutoff}
                onChange={(v) => onToggle('warn_statement_cutoff', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Patrones de gasto"
                hint="Fin de semana, después de cobrar, gasto hormiga, día pico, categorías en alza."
                value={prefs.warn_insights}
                onChange={(v) => onToggle('warn_insights', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Resumen mensual"
                hint="Un mensaje que conecta esos mismos patrones, una vez al mes."
                value={prefs.warn_monthly_summary}
                onChange={(v) => onToggle('warn_monthly_summary', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Resumen semanal"
                hint="Los lunes: cuánto gastaste la semana pasada, en qué y cómo vas con el presupuesto."
                value={prefs.warn_weekly_summary}
                onChange={(v) => onToggle('warn_weekly_summary', v)}
              />
              <View className="h-px bg-border/30" />
              <ToggleRow
                title="Pagos que dejaron de entrar"
                hint="Si una cartera se registraba sola, por el atajo o por correo, y hace días que no entra nada."
                value={prefs.warn_imports_stopped ?? true}
                onChange={(v) => onToggle('warn_imports_stopped', v)}
              />
            </Card>

            {prefs.warn_budget ? (
              <Card title="Umbral de presupuesto">
                <View className="flex-row items-center justify-between">
                  <Text className="text-text-muted flex-1 pr-2 text-sm">
                    Avisar cuando se use el {prefs.budget_threshold_pct}% o más del presupuesto de
                    una categoría.
                  </Text>
                  <View className="flex-row items-center gap-3">
                    <Pressable
                      onPress={() => onThresholdChange(prefs.budget_threshold_pct - 5)}
                      disabled={prefs.budget_threshold_pct <= 50}
                      className="h-9 w-9 items-center justify-center rounded-full bg-surface-2 active:opacity-70 disabled:opacity-40"
                      accessibilityRole="button"
                      accessibilityLabel="Bajar umbral"
                    >
                      <Text className="text-text text-lg" style={{ fontFamily: fonts.semibold }}>
                        −
                      </Text>
                    </Pressable>
                    <Text
                      className="text-text w-10 text-center text-base"
                      style={{ fontFamily: fonts.semibold }}
                    >
                      {prefs.budget_threshold_pct}%
                    </Text>
                    <IconButton
                      icon="plus"
                      size={36}
                      iconSize={16}
                      color={colors.text}
                      onPress={() => onThresholdChange(prefs.budget_threshold_pct + 5)}
                      disabled={prefs.budget_threshold_pct >= 100}
                      accessibilityLabel="Subir umbral"
                      className="rounded-full bg-surface-2 active:opacity-70"
                    />
                  </View>
                </View>
              </Card>
            ) : null}

            {prefs.warn_statement_due ? (
              <Card title="Anticipación del pago de tarjeta">
                <View className="flex-row items-center justify-between">
                  <Text className="text-text-muted flex-1 pr-2 text-sm">
                    Avisar {prefs.statement_due_days_before}{' '}
                    {prefs.statement_due_days_before === 1 ? 'día' : 'días'} antes de la fecha
                    límite de pago.
                  </Text>
                  <View className="flex-row items-center gap-3">
                    <Pressable
                      onPress={() => onStatementDaysChange(prefs.statement_due_days_before - 1)}
                      disabled={prefs.statement_due_days_before <= 1}
                      className="h-9 w-9 items-center justify-center rounded-full bg-surface-2 active:opacity-70 disabled:opacity-40"
                      accessibilityRole="button"
                      accessibilityLabel="Bajar días de anticipación"
                    >
                      <Text className="text-text text-lg" style={{ fontFamily: fonts.semibold }}>
                        −
                      </Text>
                    </Pressable>
                    <Text
                      className="text-text w-10 text-center text-base"
                      style={{ fontFamily: fonts.semibold }}
                    >
                      {prefs.statement_due_days_before}d
                    </Text>
                    <IconButton
                      icon="plus"
                      size={36}
                      iconSize={16}
                      color={colors.text}
                      onPress={() => onStatementDaysChange(prefs.statement_due_days_before + 1)}
                      disabled={prefs.statement_due_days_before >= 14}
                      accessibilityLabel="Subir días de anticipación"
                      className="rounded-full bg-surface-2 active:opacity-70"
                    />
                  </View>
                </View>
              </Card>
            ) : null}

            {saveError ? <Text className="text-expense px-1 text-xs">{saveError}</Text> : null}
          </>
        ) : null}
      </FormScroll>
    </ProFeatureGate>
  );
}

function ToggleRow({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const colors = useColors();
  return (
    <View className="flex-row items-center justify-between py-2.5">
      <View className="flex-1 pr-3">
        <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
          {title}
        </Text>
        <Text className="text-text-muted text-xs">{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          haptics.selection();
          onChange(v);
        }}
        trackColor={{ true: colors.primary, false: colors.surface2 }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/** La instalación propia, sin cuenta de pago de Apple (ver `withoutPush` en `app.config.js`). */
const SIGNED_WITHOUT_PUSH =
  Platform.OS === 'ios' && !!Constants.expoConfig?.ios?.bundleIdentifier?.endsWith('.prueba');

function DeviceCard({
  status,
  busy,
  message,
  needsSystemSettings,
  onRevalidate,
  onDisable,
  onTest,
}: {
  status: PushStatus | null;
  busy: 'revalidate' | 'disable' | 'test' | null;
  message: string | null;
  needsSystemSettings: boolean;
  onRevalidate: () => void;
  onDisable: () => void;
  onTest: () => void;
}) {
  const colors = useColors();
  if (!status) return null;

  const active = status.enabled && status.permission === 'granted' && status.subscribed;
  const unsupported = status.permission === 'unsupported';
  let title: string;
  let hint: string;
  if (unsupported) {
    title = 'No disponible en este dispositivo';
    hint =
      'Probá desde un iPhone/Android real (no un simulador) o desde un navegador con soporte de notificaciones. En iPhone tiene que estar instalada en la pantalla de inicio.';
  } else if (!status.enabled) {
    title = 'Apagados en este dispositivo';
    hint = 'No vas a recibir avisos aquí. Los del centro de notificaciones siguen apareciendo en la app.';
  } else if (status.permission === 'denied') {
    title = 'El permiso está bloqueado';
    hint =
      Platform.OS === 'web'
        ? 'No se vuelve a preguntar. En iPhone: Ajustes → Notificaciones → porksupuesto. En Android o computadora: los permisos del sitio en el navegador.'
        : 'El sistema no vuelve a preguntar: activalo desde Ajustes → Notificaciones.';
  } else if (status.permission !== 'granted') {
    title = 'Los avisos están desactivados';
    hint = 'Dale permiso para poder avisarte de recurrentes, cuotas y presupuesto.';
  } else if (!status.subscribed && SIGNED_WITHOUT_PUSH) {
    title = 'Esta app no recibe push';
    hint =
      'Está instalada con una cuenta gratuita de Apple, que no los permite. Para recibirlos en este iPhone, abrí money.wxlter.dev en Safari, agregala a la pantalla de inicio y activá los avisos ahí.';
  } else if (!status.subscribed) {
    title = 'Este dispositivo no está registrado';
    hint = 'El permiso está concedido pero no hay una suscripción viva: revalidá para registrarlo de nuevo.';
  } else {
    title = 'Activos en este dispositivo';
    hint = 'Si dejaron de llegar, revalidá: vuelve a registrar este dispositivo desde cero.';
  }

  return (
    <Card title="Este dispositivo">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-surface-2">
          <Icon name="bell" size={16} color={active ? colors.primary : colors.textMuted} />
        </View>
        <View className="flex-1">
          <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
            {title}
          </Text>
          <Text className="text-text-muted text-xs">{hint}</Text>
        </View>
      </View>

      {!unsupported ? (
        <View className="mt-3 gap-2">
          {/* En la web no hay forma de abrir los ajustes del sistema
              (`Linking.openSettings` no existe): lo explica el texto de arriba. */}
          {Platform.OS !== 'web' && (needsSystemSettings || status.permission === 'denied') ? (
            <Button label="Abrir Ajustes" onPress={() => Linking.openSettings()} />
          ) : (
            <Button
              label={status.enabled ? 'Revalidar avisos' : 'Activar avisos'}
              loading={busy === 'revalidate'}
              disabled={busy !== null}
              onPress={onRevalidate}
            />
          )}
          {active ? (
            <>
              <Button
                label="Enviar aviso de prueba"
                variant="ghost"
                loading={busy === 'test'}
                disabled={busy !== null}
                onPress={onTest}
              />
              <Button
                label="Apagar en este dispositivo"
                variant="ghost"
                loading={busy === 'disable'}
                disabled={busy !== null}
                onPress={onDisable}
              />
            </>
          ) : null}
        </View>
      ) : null}
      {message ? <Text className="text-text-muted mt-2 text-xs">{message}</Text> : null}
    </Card>
  );
}
