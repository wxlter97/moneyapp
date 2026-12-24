import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useQueryClient } from '@tanstack/react-query';

import {
  useCreatePersonalToken,
  useDeletePersonalToken,
  usePersonalTokens,
  useWallets,
} from '@/api/queries';
import { errorMessage } from '@/api/errors';
import { walletLabel } from '@/api/queries/lookups';
import type { PersonalAccessToken } from '@/api/types';
import { ProFeatureGate } from '@/components/ProFeatureGate';
import { FormScroll } from '@/components/ui/FormScroll';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { PickerRow } from '@/components/ui/PickerRow';
import { usePullRefresh } from '@/components/ui/PullRefresh';
import { TextField } from '@/components/ui/TextField';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { config } from '@/config';
import {
  activateShortcutWallet,
  clearShortcutPayments,
  flushShortcutPayments,
  forgetShortcutToken,
  hasPaymentShortcut,
  pendingShortcutPayments,
  shortcutWallets,
} from '@/lib/paymentShortcut';
import { formatDateTime } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { askNotificationPermission } from '@/lib/notifications';
import { notifyError } from '@/lib/notifyError';
import { sharePaymentShortcut } from '@/lib/sharePaymentShortcut';
import { toast } from '@/store/snackbar';
import { useWorkspaceStore } from '@/store/workspace';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

const QUICK_ADD_URL = `${config.apiUrl}/quick-add/`;

/**
 * Un iPhone/iPad, sea la app nativa o la PWA. En la PWA `Platform.OS` es
 * 'web', así que hay que mirar el user agent; y a diferencia de
 * `isIosSafari` (lib/pwaInstall), acá no importa el navegador: la app
 * Shortcuts es del sistema, así que el link de iCloud abre ahí igual venga
 * de Safari, Chrome o la pantalla de inicio.
 */
function isAppleMobile(): boolean {
  if (Platform.OS === 'ios') return true;
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent);
}

async function openShortcutLink() {
  if (!config.shortcutUrl) return;
  haptics.tap();
  await Linking.openURL(config.shortcutUrl);
}

/**
 * Cuerpo de "Atajos", en `src/screens/` (no en `src/app/`) para que
 * `app/(app)/shortcuts.tsx` pueda cargarlo con `lazy()` sin que Expo Router
 * también lo registre como su propia ruta.
 *
 * Tokens personales para agregar gastos desde un Atajo de Apple Shortcuts
 * (p. ej. disparado por la notificación de Apple Pay) sin abrir la app. El
 * JWT normal dura minutos y se renueva solo — un Atajo necesita algo que
 * viva indefinidamente, por eso es una credencial aparte y revocable.
 */
export default function ShortcutsScreen() {
  const tokensQ = usePersonalTokens();
  const walletsQ = useWallets();
  const createToken = useCreatePersonalToken();
  const deleteToken = useDeletePersonalToken();

  const [name, setName] = useState('');
  const [walletId, setWalletId] = useState<string | null>(null);
  const [walletPickerOpen, setWalletPickerOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [justCreated, setJustCreated] = useState<PersonalAccessToken | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  // Con la acción propia de la app, armarlo a mano queda como alternativa.
  const [showManual, setShowManual] = useState(!hasPaymentShortcut);

  const tokens = tokensQ.data ?? [];
  const refresh = usePullRefresh(tokensQ.isFetching && !tokensQ.isLoading, () => tokensQ.refetch());

  const walletOptions = useMemo(
    () => (walletsQ.data ?? []).map((w) => ({ value: w.id, label: walletLabel(w) })),
    [walletsQ.data],
  );

  // Sin link configurado (`EXPO_PUBLIC_SHORTCUT_URL`), o fuera de un
  // dispositivo Apple, sólo quedan las instrucciones para armarlo a mano.
  const canInstall = Boolean(config.shortcutUrl) && isAppleMobile();

  async function onCreate() {
    const trimmed = name.trim();
    if (!trimmed || !walletId) return;
    setCreateError(null);
    try {
      const token = await createToken.mutateAsync({ name: trimmed, walletId });
      haptics.success();
      setJustCreated(token);
      setName('');
      setWalletId(null);
    } catch (err) {
      haptics.error();
      setCreateError(errorMessage(err, 'No se pudo generar el token.'));
    }
  }

  async function onRevoke(id: string) {
    try {
      await deleteToken.mutateAsync(id);
      forgetShortcutToken(id);
      haptics.success();
    } catch (err) {
      notifyError(err, 'No se pudo revocar el token.');
    } finally {
      setConfirmRevokeId(null);
    }
  }

  return (
    <ProFeatureGate feature="quick_add">
      <FormScroll
        contentContainerClassName="gap-4 py-2"
        refreshControl={refresh}
      >
        <Card>
          <Text className="text-text-muted text-sm leading-5">
            {hasPaymentShortcut
              ? 'Registrá solos los pagos que hacés con Apple Pay, sin abrir la app.'
              : 'Registrá los gastos solos cuando tu banco o Wallet te avisan de una compra, sin abrir la app. Cada token queda fijo a una cartera; para otra tarjeta, generá otro.'}
          </Text>
        </Card>

        {hasPaymentShortcut ? <NativeActionCards /> : null}

        {justCreated ? (
          <RevealedTokenCard
            token={justCreated}
            canInstall={canInstall}
            onDismiss={() => setJustCreated(null)}
          />
        ) : null}

        {tokensQ.isLoading ? (
          <LoadingState />
        ) : tokensQ.isLoadingError ? (
          <ErrorState error={tokensQ.error} onRetry={tokensQ.refetch} />
        ) : tokens.length > 0 ? (
          <Card title="Tus tokens">
            {tokens.map((t, i) => (
              <View key={t.id}>
                {i > 0 ? <View className="h-px bg-border/30" /> : null}
                <TokenRow
                  token={t}
                  confirming={confirmRevokeId === t.id}
                  onAskRevoke={() => setConfirmRevokeId(t.id)}
                  onCancelRevoke={() => setConfirmRevokeId(null)}
                  onRevoke={() => onRevoke(t.id)}
                  revoking={deleteToken.isPending && confirmRevokeId === t.id}
                />
              </View>
            ))}
          </Card>
        ) : hasPaymentShortcut ? null : (
          <EmptyState
            title="Sin tokens todavía"
            hint="Generá uno abajo para poder usarlo en un Atajo."
          />
        )}

        {showManual ? (
          <>
            <Card title="Generar uno nuevo">
              <View className="gap-3">
                <TextField
                  label="Nombre"
                  placeholder="p. ej. iPhone de Juan"
                  value={name}
                  onChangeText={(t) => {
                    setName(t);
                    if (createError) setCreateError(null);
                  }}
                />
                <PickerRow
                  label="Cartera"
                  options={walletOptions}
                  value={walletId}
                  onChange={(v) => {
                    setWalletId(v);
                    setWalletPickerOpen(false);
                  }}
                  open={walletPickerOpen}
                  onToggle={() => setWalletPickerOpen((v) => !v)}
                  placeholder={walletsQ.isLoading ? 'Cargando…' : 'Elegir'}
                />
                {createError ? <Text className="text-expense text-xs">{createError}</Text> : null}
                <Button
                  label="Generar token"
                  loading={createToken.isPending}
                  disabled={!name.trim() || !walletId}
                  onPress={onCreate}
                />
              </View>
            </Card>

            {canInstall ? <InstallShortcutCard /> : null}

            <SetupInstructionsCard manualAlternative={canInstall} />
          </>
        ) : (
          <Button label="Armarlo a mano con un token" variant="ghost" onPress={() => setShowManual(true)} />
        )}
      </FormScroll>
    </ProFeatureGate>
  );
}

/** La acción de la app para Atajos: se activa por cartera, sin tokens a la vista. */
function NativeActionCards() {
  const { data: tokens } = usePersonalTokens();
  const { data: wallets, isLoading } = useWallets();
  const workspaceId = useWorkspaceStore((s) => s.activeId);
  const queryClient = useQueryClient();
  const createToken = useCreatePersonalToken();
  const deleteToken = useDeletePersonalToken();
  const [saved, setSaved] = useState(shortcutWallets);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [sending, setSending] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  useEffect(() => {
    void pendingShortcutPayments().then(setWaiting);
  }, []);

  async function onSendWaiting() {
    setSending(true);
    try {
      if ((await flushShortcutPayments()) > 0) {
        void queryClient.invalidateQueries({ queryKey: ['ws'], type: 'all' });
      }
      const left = await pendingShortcutPayments();
      setWaiting(left);
      if (left > 0) toast('No se pudieron enviar. Revisá la conexión y que la cartera esté activada.');
    } finally {
      setSending(false);
    }
  }

  async function onDiscardWaiting() {
    await clearShortcutPayments().catch((err) => notifyError(err, 'No se pudieron descartar.'));
    setDiscarding(false);
    setWaiting(await pendingShortcutPayments());
  }

  async function onToggle(walletId: string, tokenId: string | undefined) {
    if (!workspaceId) return;
    setBusyId(walletId);
    try {
      if (tokenId) {
        await deleteToken.mutateAsync(tokenId);
        forgetShortcutToken(tokenId);
      } else {
        const created = await createToken.mutateAsync({ name: 'Acción de Atajos', walletId });
        try {
          activateShortcutWallet(created, workspaceId);
          // Para avisar qué se registró; sin permiso, igual se registra.
          await askNotificationPermission();
        } catch (err) {
          // Que no quede en el servidor un token que nadie tiene.
          await deleteToken.mutateAsync(created.id).catch(() => {});
          throw err;
        }
      }
      haptics.success();
    } catch (err) {
      notifyError(err, tokenId ? 'No se pudo desactivar.' : 'No se pudo activar.');
    } finally {
      setSaved(shortcutWallets());
      setBusyId(null);
    }
  }

  async function onAddShortcut() {
    haptics.tap();
    try {
      await sharePaymentShortcut();
    } catch (err) {
      notifyError(err, 'No se pudo abrir el atajo.');
    }
  }

  return (
    <>
      {waiting > 0 ? (
        <Card title={waiting === 1 ? '1 pago sin enviar' : `${waiting} pagos sin enviar`}>
          <View className="gap-3">
            <Text className="text-text-muted text-sm leading-5">
              {discarding
                ? '¿Descartarlos? No quedaron registrados en ningún otro lado.'
                : 'Se guardaron en este iPhone porque no había conexión o la cartera no estaba activada.'}
            </Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label={discarding ? 'Cancelar' : 'Descartar'}
                  variant="ghost"
                  onPress={() => setDiscarding((d) => !d)}
                />
              </View>
              <View className="flex-1">
                <Button
                  label={discarding ? 'Descartar' : 'Enviar ahora'}
                  loading={sending}
                  onPress={discarding ? onDiscardWaiting : onSendWaiting}
                />
              </View>
            </View>
          </View>
        </Card>
      ) : null}
      <Card title="1. Activá la cartera de tu tarjeta">
        {isLoading ? <LoadingState /> : null}
        {(wallets ?? []).map((w, i) => {
          // Si el token se revocó desde otro lado, la acción ya no funciona.
          const active = saved.find(
            (s) => s.id === w.id && (!tokens || tokens.some((t) => t.id === s.tokenId)),
          );
          return (
            <View key={w.id}>
              {i > 0 ? <View className="h-px bg-border/30" /> : null}
              <View className="flex-row items-center gap-3 py-2">
                <Text className="text-text flex-1 text-base" numberOfLines={1}>
                  {walletLabel(w)}
                </Text>
                <Button
                  label={active ? 'Desactivar' : 'Activar'}
                  accessibilityLabel={`${active ? 'Desactivar' : 'Activar'} ${walletLabel(w)}`}
                  variant={active ? 'ghost' : 'primary'}
                  loading={busyId === w.id}
                  disabled={busyId !== null}
                  onPress={() => onToggle(w.id, active?.tokenId)}
                />
              </View>
            </View>
          );
        })}
      </Card>

      <Card title="2. Agregá el atajo">
        <View className="gap-3">
          <Button
            label="Agregar a Atajos"
            disabled={saved.length === 0 || busyId !== null}
            onPress={onAddShortcut}
          />
          <Text className="text-text-muted text-sm leading-5">
            En la hoja que se abre, elegí «Atajos» y después «Agregar atajo».
          </Text>
        </View>
      </Card>

      <Card title="3. Que se ejecute al pagar">
        <View className="gap-3">
          <Text className="text-text-muted text-sm leading-5">
            En el atajo «Registrar pago», tocá «Editar», buscá «Wallet» y elegí el que aparece bajo
            «Automatización». Queda para cualquier tarjeta.
          </Text>
          {saved.length > 1 ? (
            <Text className="text-text-muted text-sm leading-5">
              Como activaste más de una cartera, armá un atajo por tarjeta: en cada uno cambiá
              «Cualquier tarjeta» por la tarjeta y elegí su «Cartera».
            </Text>
          ) : null}
          <Text className="text-text-muted text-sm leading-5">
            Por último, tocá ▶ una vez y permití el acceso a porksupuesto. Así no te lo pide en
            medio de un pago. Va a decir que no llegó ningún monto: es lo esperado.
          </Text>
          <Text className="text-text-muted text-xs leading-4">
            Funciona al pagar con Apple Pay acercando el iPhone (iOS 27 o posterior). Si no
            reconocemos el comercio, si parece repetido o si es en otra moneda, el gasto queda en
            Importaciones para que lo revises. Sin señal, se guarda y se envía después.
          </Text>
        </View>
      </Card>
    </>
  );
}

function TokenRow({
  token,
  confirming,
  onAskRevoke,
  onCancelRevoke,
  onRevoke,
  revoking,
}: {
  token: PersonalAccessToken;
  confirming: boolean;
  onAskRevoke: () => void;
  onCancelRevoke: () => void;
  onRevoke: () => void;
  revoking: boolean;
}) {
  const colors = useColors();

  return (
    <View className="py-3">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-surface-2">
          <Icon name="bolt" size={16} color={colors.textMuted} />
        </View>
        <View className="flex-1">
          <Text className="text-text text-base" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
            {token.name}
          </Text>
          <Text className="text-text-muted text-xs" numberOfLines={1}>
            {token.wallet_name} · {token.prefix}…
          </Text>
        </View>
        <Text className="text-text-muted text-[11px]">
          {token.last_used_at ? formatDateTime(token.last_used_at) : 'Nunca usado'}
        </Text>
      </View>

      {confirming ? (
        <View className="mt-3 gap-2 rounded-2xl bg-expense/10 p-3">
          <Text className="text-text text-sm">
            ¿Revocar «{token.name}»? El Atajo que lo use deja de funcionar.
          </Text>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button label="Cancelar" variant="ghost" onPress={onCancelRevoke} />
            </View>
            <View className="flex-1">
              <Button label="Revocar" loading={revoking} onPress={onRevoke} />
            </View>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={onAskRevoke}
          className="mt-2 self-start py-1 active:opacity-60"
          accessibilityRole="button"
        >
          <Text className="text-expense text-xs">Revocar</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Instalar el Atajo ya armado, desde el link de iCloud. Sólo se muestra en
 * dispositivos Apple y con `config.shortcutUrl` cargado. */
function InstallShortcutCard() {
  return (
    <Card title="Instalar el atajo">
      <View className="gap-3">
        <Text className="text-text-muted text-sm leading-5">
          Al importarlo, Shortcuts te va a pedir el token. Copialo antes de tocar el botón —
          si ya no lo tenés a mano, generá uno nuevo acá arriba (por seguridad no volvemos a
          mostrar los viejos).
        </Text>
        <Button label="Instalar atajo" onPress={openShortcutLink} />
      </View>
    </Card>
  );
}

function RevealedTokenCard({
  token,
  canInstall,
  onDismiss,
}: {
  token: PersonalAccessToken;
  canInstall: boolean;
  onDismiss: () => void;
}) {
  const colors = useColors();
  const [copied, setCopied] = useState(false);
  // `copied` se apaga solo a los 2s (es el feedback del ícono); este otro no,
  // porque habilita el botón de instalar: el Atajo pide el token al
  // importarse, así que instalar antes de copiarlo deja el paso a medias.
  const [copiedOnce, setCopiedOnce] = useState(false);

  async function onCopy() {
    if (!token.token) return;
    // A mano se pega entero en el encabezado; el Atajo ya armado pone el «Bearer» él.
    await Clipboard.setStringAsync(canInstall ? token.token : `Bearer ${token.token}`);
    haptics.success();
    setCopied(true);
    setCopiedOnce(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="border border-primary/30">
      <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
        Guardalo ahora — no lo vamos a volver a mostrar
      </Text>
      <Text className="text-text-muted mt-1 text-xs leading-4">
        {canInstall
          ? 'Copialo y después instalá el Atajo: te lo va a pedir al importarlo.'
          : 'Se copia listo para pegar en el encabezado Authorization (paso 4 de abajo).'}
      </Text>

      <Pressable
        onPress={onCopy}
        className="mt-3 flex-row items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5 active:opacity-70"
        accessibilityRole="button"
        accessibilityLabel="Copiar token"
      >
        <Text
          className="text-text mr-2 flex-1 text-sm"
          style={{ fontFamily: fonts.semibold }}
          numberOfLines={1}
        >
          {token.token}
        </Text>
        <Icon name={copied ? 'check' : 'copy'} size={16} color={copied ? colors.income : colors.textMuted} />
      </Pressable>

      {canInstall ? (
        <View className="mt-3">
          <Button
            label="Instalar atajo"
            disabled={!copiedOnce}
            onPress={openShortcutLink}
          />
        </View>
      ) : null}

      <Pressable onPress={onDismiss} className="mt-3 self-start py-1 active:opacity-60" accessibilityRole="button">
        <Text className="text-text-muted text-xs">Ya lo guardé</Text>
      </Pressable>
    </Card>
  );
}

function SetupInstructionsCard({ manualAlternative }: { manualAlternative: boolean }) {
  return (
    <Card title={manualAlternative ? 'O armalo a mano' : 'Cómo armarlo en el iPhone'}>
      <View className="gap-3">
        <Step n={1} text="Generá un token arriba y copialo." />
        <Step
          n={2}
          text="En la app Atajos: Automatización → nueva → «Notificación» (iOS 27 o posterior). Elegí la app de tu banco, o Wallet, y que se ejecute de inmediato, sin preguntar."
        />
        <Step n={3} text="Agregá la acción «Obtener contenido de URL» con esta dirección y el método POST." />
        <CopyRow label="URL" value={QUICK_ADD_URL} />
        <Step n={4} text="En Encabezados, agregá Authorization y pegá el token." />
        <Step
          n={5}
          text="En el cuerpo (JSON), agregá dos campos de texto: title con el título de la notificación y text con su contenido."
        />

        <Text className="text-text-muted text-xs leading-4">
          Leemos el monto y el comercio de la notificación. Si ya conocemos el comercio, el gasto se
          registra solo; si no, queda en Importaciones para que elijas la categoría. Los avisos sin
          monto se ignoran.
        </Text>
        <Text className="text-text-muted text-xs leading-4">
          ¿Pagás con Apple Pay o tenés un iOS anterior? Usá el disparador «Wallet» (o «Transacción») y
          mandá amount con el monto y merchant con el comercio, en vez de title y text.
        </Text>
      </View>
    </Card>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  const [copied, setCopied] = useState(false);
  return (
    <Pressable
      onPress={async () => {
        await Clipboard.setStringAsync(value);
        haptics.success();
        setCopied(true);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Copiar ${label}`}
      className="flex-row items-center gap-2 rounded-xl bg-surface-2 px-3 py-3 active:opacity-70"
    >
      <View className="flex-1 gap-1">
        <Text className="text-text-muted text-[10px] uppercase tracking-wide">{label}</Text>
        <Text className="text-text text-xs" style={{ fontFamily: fonts.semibold }}>
          {value}
        </Text>
      </View>
      <Icon name={copied ? 'check' : 'copy'} size={16} color={copied ? colors.income : colors.textMuted} />
    </Pressable>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View className="flex-row gap-2.5">
      <View className="mt-0.5 h-5 w-5 items-center justify-center rounded-full bg-surface-2">
        <Text className="text-text-muted text-[11px]" style={{ fontFamily: fonts.semibold }}>
          {n}
        </Text>
      </View>
      <Text className="text-text-muted flex-1 text-sm leading-5">{text}</Text>
    </View>
  );
}
