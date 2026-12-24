import { useEffect, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { Redirect, router, Stack } from 'expo-router';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { useCreateWorkspace, useWorkspaces } from '@/api/queries';
import { errorMessage } from '@/api/errors';
import { OutboxSync } from '@/components/OutboxSync';
import { AppLockGate } from '@/components/security/AppLockGate';
import {
  addNotificationTapListener,
  registerDevice,
  registerForPushNotificationsAsync,
} from '@/lib/notifications';
import { routeForNotification } from '@/lib/notificationRouting';
import { usePushPrefStore } from '@/store/pushPref';
import { useAuthStore } from '@/store/auth';
import { useSecurityStore } from '@/store/security';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { WidgetSync } from '@/widgets/WidgetSync';

// Al recargar (o entrar por un enlace directo) estando en un formulario de
// `DIALOG_OPTIONS`, monta las tabs detrás: sin esto el diálogo quedaba sobre
// un fondo vacío, y cerrarlo no tenía a dónde volver.
export const unstable_settings = { anchor: '(tabs)' };

type StackOptions = ComponentProps<typeof Stack.Screen>['options'] & object;

/**
 * Formularios rápidos de alta/edición (`<Screen variant="drawer">`): en web se
 * presentan como `transparentModal` para que la pantalla de atrás siga visible
 * y montada detrás -- con `modal`, expo-router la saca y el diálogo quedaba
 * sobre un fondo vacío. En desktop `Screen` los dibuja como un diálogo
 * centrado con fondo oscurecido; en web angosto, a pantalla completa (opaco).
 * Ver https://docs.expo.dev/router/advanced/web-modals/.
 */
const DIALOG_OPTIONS: StackOptions = {
  presentation: Platform.OS === 'web' ? 'transparentModal' : 'modal',
  animation: Platform.OS === 'web' ? 'none' : undefined,
  headerShown: false,
};

function Centered({ children }: { children: React.ReactNode }) {
  return <View className="flex-1 items-center justify-center bg-bg px-8 gap-4">{children}</View>;
}

/** Tocar un aviso salta al workspace y a la pantalla correspondiente. Se monta junto al
 * `Stack`: antes no hay a dónde navegar, y el toque que abre la app se perdía. */
function NotificationTaps() {
  const setActiveId = useWorkspaceStore((s) => s.setActiveId);
  useEffect(() => {
    return addNotificationTapListener((data) => {
      if (typeof data.workspace === 'string') setActiveId(data.workspace);
      router.push(routeForNotification(data));
    });
  }, [setActiveId]);
  return null;
}

export default function AppLayout() {
  const colors = useColors();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const wsHydrated = useWorkspaceStore((s) => s.hydrated);
  const activeId = useWorkspaceStore((s) => s.activeId);
  const setWorkspaces = useWorkspaceStore((s) => s.setWorkspaces);
  const securityHydrated = useSecurityStore((s) => s.hydrated);

  const enabled = status === 'authenticated';
  const wsQuery = useWorkspaces({ enabled });
  const createWs = useCreateWorkspace();
  const [newName, setNewName] = useState('');
  const [createErr, setCreateErr] = useState<string | null>(null);

  async function createWorkspace() {
    setCreateErr(null);
    try {
      await createWs.mutateAsync(newName.trim());
      setNewName('');
    } catch (err) {
      setCreateErr(errorMessage(err, 'No se pudo crear el presupuesto.'));
    }
  }

  useEffect(() => {
    if (wsQuery.data) setWorkspaces(wsQuery.data);
  }, [wsQuery.data, setWorkspaces]);

  // Registro del dispositivo para recordatorios push: best-effort, sin
  // molestar si no hay permiso, es un simulador, o falta el dev build (ver
  // lib/notifications.ts) — el usuario siempre puede reintentar a mano
  // desde Herramientas → Notificaciones.
  // Respeta el "apagar avisos en este dispositivo" (Notificaciones): sin esperar
  // a que se lea de disco, un dispositivo apagado se volvería a registrar solo.
  const pushEnabled = usePushPrefStore((s) => s.enabled);
  const pushPrefHydrated = usePushPrefStore((s) => s.hydrated);
  useEffect(() => {
    if (status !== 'authenticated' || !pushPrefHydrated || !pushEnabled) return;
    registerForPushNotificationsAsync()
      .then((device) => (device ? registerDevice(device) : undefined))
      .catch(() => {});
  }, [status, pushEnabled, pushPrefHydrated]);

  // Cuenta nueva (ver `User.onboarding_completed`, default `false` sólo para
  // las que se crean desde acá en más -- las de antes ya nacen en `true`):
  // una sola vez, apenas hay un workspace activo, la manda al tour en vez de
  // dejarla entrar directo a un dashboard vacío sin ninguna explicación.
  // `onboarding.tsx` es quien la saca de ahí (termina o salta el tour).
  useEffect(() => {
    if (activeId && user && !user.onboarding_completed) {
      router.replace('/onboarding');
    }
  }, [activeId, user]);

  if (status === 'loading') {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }

  if (status === 'anonymous') return <Redirect href="/login" />;

  // Autenticado: esperamos a conocer los workspaces del usuario (+ el store
  // de seguridad, para que `AppLockGate` pueda leer `enabled` ya hidratado
  // en su primer render y no arriesgue un flash de contenido sin bloquear).
  if (!wsHydrated || !securityHydrated || wsQuery.isPending) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }

  if (wsQuery.isLoadingError) {
    return (
      <Centered>
        <Text className="text-text text-center">
          No se pudieron cargar tus presupuestos.
        </Text>
        <Text className="text-text-muted text-center text-sm">
          {errorMessage(wsQuery.error)}
        </Text>
        <Button label="Reintentar" onPress={() => wsQuery.refetch()} />
        <Button label="Cerrar sesión" variant="ghost" onPress={signOut} />
      </Centered>
    );
  }

  if ((wsQuery.data?.length ?? 0) === 0) {
    return (
      <Centered>
        <Text className="text-text text-lg font-semibold text-center">
          Aún no tenés ningún presupuesto
        </Text>
        <Text className="text-text-muted text-center text-sm">
          Creá uno para empezar, o pedí que te inviten a uno existente.
        </Text>
        <View className="w-full max-w-[300px] gap-3">
          <TextField
            label="Nombre del presupuesto"
            placeholder="Casa, Viaje, Negocio…"
            value={newName}
            onChangeText={setNewName}
            error={createErr ?? undefined}
            onSubmitEditing={createWorkspace}
          />
          <Button
            label="Crear presupuesto"
            loading={createWs.isPending}
            disabled={!newName.trim()}
            onPress={createWorkspace}
          />
          <Button label="Cerrar sesión" variant="ghost" onPress={signOut} />
        </View>
      </Centered>
    );
  }

  if (!activeId) {
    // la lista llegó pero el store aún no fijó el activo: un frame de espera
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }

  return (
    <AppLockGate>
      <WidgetSync />
      <OutboxSync />
      <NotificationTaps />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="transaction/new"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="transaction/[id]"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="pending"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="wallet/new"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="wallet/[id]"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="categories"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="period-review"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="fixed-costs"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="emergency-fund"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="year-review"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="daily-balance"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="split-income"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="home-layout"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="debt-plan"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="budget-cover"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="budget-edit"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="recurring"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="recurring/new"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="recurring/[id]"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="installments"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="installment/new"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="installment/[id]"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="export"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="reset"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="category/new"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="category/[id]"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen
          name="imports"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="import/[id]"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="net-worth-history"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="category-transactions"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="wallet-transactions"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="members"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="invitations"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="shortcuts"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="notifications"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="security"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="two-factor"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="password"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="workspaces"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="currencies"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="split-transaction"
          options={DIALOG_OPTIONS}
        />
        <Stack.Screen name="split-people" options={DIALOG_OPTIONS} />
        <Stack.Screen name="support-new" options={DIALOG_OPTIONS} />
        <Stack.Screen name="support-ticket" options={DIALOG_OPTIONS} />
        <Stack.Screen
          name="balances"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="achievements"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="wallet-reconcile"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="can-afford"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="chat"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="support"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="trends"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="statements"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="statement/[id]"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="loyalty"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="loyalty/[wallet]"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="loyalty/redeem"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="loyalty/adjust"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="tags"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="merchant-rules"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="tag-transactions"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="backup"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="hidden-wallets"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="statement-scan"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="import-excel"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="about"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="help"
          options={{ presentation: 'modal', headerShown: false }}
        />
        {/* No es un modal como el resto: se siente pantalla completa a
            propósito (es un tour, no una hoja que se descarta con un
            gesto) -- `gestureEnabled: false` evita salir a mitad de camino
            con el swipe-back de iOS ("Saltar" es la salida explícita). */}
        <Stack.Screen
          name="onboarding"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="tools/[group]"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="account"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="delete-account"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="terms"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="privacy"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="refund-policy"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="pro"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="placed-order"
          options={{ presentation: 'modal', headerShown: false }}
        />
        <Stack.Screen
          name="notification-center"
          options={{ presentation: 'modal', headerShown: false }}
        />
      </Stack>
    </AppLockGate>
  );
}
