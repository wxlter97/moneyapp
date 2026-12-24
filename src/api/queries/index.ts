/**
 * Hooks de React Query por recurso. Todos leen el workspace activo del store
 * y se deshabilitan si aún no hay uno seleccionado.
 */
import type { PickedUpload } from '@/lib/export';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { fromByteArray as encodeBase64 } from 'base64-js';
import { useCallback, useMemo } from 'react';

import * as res from '@/api/resources';
import type {
  BudgetPeriod,
  BudgetReport,
  DashboardSummary,
  NetWorthBreakdown,
  Wallet,
  WalletPeriodSummary,
  CategoryBudgetInput,
  CoverBudgetInput,
  CategoryInput,
  ConfirmEmailImportInput,
  ConfirmManyItem,
  MerchantRuleInput,
  CreditCardStatementSummary,
  EmailImportStatus,
  ISODate,
  InstallmentPurchaseInput,
  Money,
  MyPlan,
  NotificationPreferences,
  RecurringExpenseInput,
  RegisterRefundInput,
  SetForwardBudgetInput,
  SplitPeopleInput,
  SupportTicketInput,
  LoyaltyMovementInput,
  TransactionInput,
  TransactionSplitPart,
  WalletInput,
  WorkspaceBackup,
} from '@/api/types';
import { track } from '@/lib/analytics';
import { todayISO } from '@/lib/date';
import type { FeatureKey } from '@/lib/planFeatures';
import { periodStart } from '@/lib/periods';
import {
  budgetWithUnsent,
  buildUnsent,
  listWithUnsent,
  netWorthWithUnsent,
  pagesWithUnsent,
  periodWithUnsent,
  summaryWithUnsent,
  totalsWithUnsent,
  walletWithUnsent,
  type Unsent,
} from '@/lib/unsent';
import { useAuthStore } from '@/store/auth';
import { useOutboxStore } from '@/store/outbox';
import { useWorkspaceStore } from '@/store/workspace';
import { qk } from './keys';

/**
 * Invalida todo lo scoped al workspace activo (tras una mutación).
 *
 * A propósito NO devuelve la promesa de `invalidateQueries`: los ~40 sitios
 * que hacen `onSuccess: invalidate` pasan esta función tal cual como
 * callback, y React Query espera lo que ese callback devuelva antes de
 * resolver `mutateAsync`. Si devolviera la promesa, cada "guardar" se
 * quedaba esperando el refetch de TODO el workspace (historial, dashboard,
 * presupuestos...) antes de cerrar el modal o navegar -- de ahí la
 * sensación de espera. Al no devolverla, el refetch sigue en segundo plano
 * (las queries montadas se actualizan solas al llegar) y la UI reacciona
 * apenas responde el POST/PATCH/DELETE en sí.
 */
function useInvalidateWorkspace() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['ws', ws], type: 'all' });
    // Confirmar una importación o pagar una tarjeta resuelve su aviso en el servidor.
    void qc.invalidateQueries({ queryKey: qk.notifications() });
    void qc.invalidateQueries({ queryKey: qk.unreadNotificationCount() });
  };
}

/** `budget_period` del workspace activo (default 'monthly' mientras no cargó
 * la lista de workspaces todavía). */
function useActiveWeekStart(): number {
  return useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId)?.week_start_day ?? 0);
}

function useActiveBudgetPeriod(): BudgetPeriod {
  return useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.budget_period ?? 'monthly',
  );
}

/** El `period_start` "de hoy" para el workspace activo -- default de
 * `useCategoryBudgets`/`useBudgetReport` cuando no se pasa uno explícito. */
function useCurrentBudgetPeriodStart(): ISODate {
  const budgetPeriod = useActiveBudgetPeriod();
  const weekStart = useActiveWeekStart();
  return periodStart(todayISO(), budgetPeriod, weekStart);
}

function useActiveWs() {
  return useWorkspaceStore((s) => s.activeId);
}

/**
 * Lo anotado sin conexión en este presupuesto, para sumarlo a lo que trae el servidor
 * (ver `lib/unsent.ts`). `null` si no hay nada, que es lo normal: ahí no pide nada.
 */
function useUnsent(): Unsent | null {
  const ws = useActiveWs();
  const userId = useAuthStore((s) => s.user?.id);
  const all = useOutboxStore((s) => s.items);
  const baseCurrency = useWorkspaceStore(
    (s) => s.workspaces.find((w) => w.id === s.activeId)?.base_currency ?? 'USD',
  );
  const items = useMemo(
    () => all.filter((i) => i.userId === userId && i.workspaceId === ws && !i.error),
    [all, userId, ws],
  );
  const enabled = !!ws && items.length > 0;
  // Las mismas consultas que sus hooks, sin pasar por acá otra vez.
  const wallets = useQuery({
    queryKey: qk.ws(ws).wallets(undefined),
    queryFn: () => res.wallets.list(),
    enabled,
  }).data;
  const categories = useQuery({
    queryKey: qk.ws(ws).categories(),
    queryFn: () => res.categories.list(),
    enabled,
  }).data;
  const rates = useQuery({
    queryKey: qk.ws(ws).exchangeRates(),
    queryFn: () => res.exchangeRates.list(),
    enabled,
  }).data;
  return useMemo(
    () =>
      enabled && wallets && categories
        ? buildUnsent(items, wallets, categories, rates ?? [], baseCurrency)
        : null,
    [enabled, items, wallets, categories, rates, baseCurrency],
  );
}

type Opts<T> = Omit<UseQueryOptions<T, Error, T, readonly unknown[]>, 'queryKey' | 'queryFn'>;

// --- workspaces ---------------------------------------------------------
export function useWorkspaces(opts?: Opts<Awaited<ReturnType<typeof res.workspaces.list>>>) {
  return useQuery({
    queryKey: qk.workspaces(),
    queryFn: res.workspaces.list,
    ...opts,
  });
}

export function useCreateWorkspace() {
  const qc = useQueryClient();
  const setActiveId = useWorkspaceStore((s) => s.setActiveId);
  return useMutation({
    mutationFn: (name: string) => res.workspaces.create(name),
    onSuccess: async (workspace) => {
      track('workspace_created');
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
      setActiveId(workspace.id); // salta al presupuesto recién creado
    },
  });
}

export function useRenameWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => res.workspaces.rename(id, name),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.workspaces() }),
  });
}

/** Borra un presupuesto (no el activo necesariamente -- ver `workspaces.tsx`).
 * Si borra el activo, quien llama debe elegir otro y actualizar el store. */
export function useDeleteWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => res.workspaces.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.workspaces() }),
  });
}

export function useResetWorkspace() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, scope }: { id: string; scope: res.ResetScope }) =>
      res.workspaces.reset(id, scope),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ws', ws], type: 'all' }),
  });
}

/** Trae el respaldo completo del workspace (para descargarlo). No cachea:
 * cada llamada pide un snapshot fresco. */
export function useDownloadBackup() {
  return useMutation({
    mutationFn: (id: string) => res.workspaces.backup(id),
  });
}

/** Reemplaza TODO el contenido del workspace por el de un respaldo. Irreversible. */
export function useRestoreWorkspace() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, backup }: { id: string; backup: WorkspaceBackup }) =>
      res.workspaces.restore(id, backup),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ws', ws], type: 'all' }),
  });
}

/** Genera una dirección de importación nueva para el workspace; invalida la anterior. */
export function useRotateInboundToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => res.workspaces.rotateInboundToken(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.workspaces() }),
  });
}

/** Moneda de los totales agregados (patrimonio, presupuesto, flujo). Solo owner. */
export function useSetBaseCurrency() {
  const invalidate = useInvalidateWorkspace();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, currency }: { id: string; currency: string }) =>
      res.workspaces.setBaseCurrency(id, currency),
    onSuccess: async () => {
      invalidate(); // los reportes cacheados quedan en la moneda vieja
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

/** Cadencia del presupuesto (diario/semanal/quincenal/mensual/anual). Solo
 * owner. Cambiarla no reescribe los presupuestos ya guardados -- ver
 * docstring de `WorkspaceSerializer.update` en el backend. */
export function useSetBudgetPeriod() {
  const invalidate = useInvalidateWorkspace();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, period }: { id: string; period: BudgetPeriod }) =>
      res.workspaces.setBudgetPeriod(id, period),
    onSuccess: async () => {
      invalidate(); // el reporte/lista de presupuesto cacheados quedan con la cadencia vieja
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

/** Día de inicio de la semana del presupuesto semanal. Solo owner. */
export function useSetWeekStartDay() {
  const invalidate = useInvalidateWorkspace();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: number }) => res.workspaces.setWeekStartDay(id, day),
    onSuccess: async () => {
      invalidate(); // los períodos cacheados quedan con la grilla de semanas vieja
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

/** Interruptor global de la provisión acumulada. Solo owner. */
export function useSetRolloverSurplus() {
  const invalidate = useInvalidateWorkspace();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) =>
      res.workspaces.setRolloverSurplus(id, value),
    onSuccess: async () => {
      invalidate(); // el reporte de presupuesto cambia (provisión visible o no)
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

/** Vuelve a calcular lo acumulado desde el historial; sin `apply` sólo muestra qué cambia. */
export function useRecalculateProvisions() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, apply }: { id: string; apply: boolean }) =>
      res.workspaces.recalculateProvisions(id, apply),
    onSuccess: (_changes, { apply }) => {
      if (apply) invalidate();
    },
  });
}

/** Pone en cero lo acumulado de todas las categorías. Solo owner. */
export function useResetProvisions() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.workspaces.resetProvisions(id),
    onSuccess: invalidate,
  });
}

// --- tasas de cambio (workspace activo) -------------------------------
export function useExchangeRates() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).exchangeRates(),
    queryFn: () => res.exchangeRates.list(),
    enabled: !!ws,
  });
}

export function useSetExchangeRate() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ currency, rate }: { currency: string; rate: string }) =>
      res.exchangeRates.set(currency, rate),
    onSuccess: invalidate,
  });
}

export function useDeleteExchangeRate() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.exchangeRates.remove(id),
    onSuccess: invalidate,
  });
}

// --- miembros del workspace activo ----------------------------------------
export function useMemberships() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).memberships(),
    queryFn: () => res.memberships.list(),
    enabled: !!ws,
  });
}

export function useInviteMember() {
  const invalidate = useInvalidateWorkspace();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ email, role }: { email: string; role?: 'owner' | 'member' }) =>
      res.memberships.invite(email, role),
    onSuccess: async () => {
      invalidate();
      // el `member_count` de la lista de workspaces también cambió
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

// --- invitaciones A MÍ (por mi correo, en cualquier workspace) -------------
export function useMyInvitations() {
  return useQuery({
    queryKey: qk.myInvitations(),
    queryFn: () => res.invitations.mine(),
  });
}

export function useAcceptInvitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => res.invitations.accept(token),
    onSuccess: async () => {
      track('invitation_accepted');
      await qc.invalidateQueries({ queryKey: qk.myInvitations() });
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

/** Vista pública del enlace de invitación (`budget://invite/<token>`), sin sesión. */
export function useInvitationPreview(token: string | undefined) {
  return useQuery({
    queryKey: ['invitations', 'preview', token],
    queryFn: () => res.invitations.preview(token!),
    enabled: !!token,
    retry: false,
  });
}

export function useDeclineInvitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => res.invitations.decline(token),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.myInvitations() }),
  });
}

export function useUpdateMembershipRole() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: 'owner' | 'member' }) =>
      res.memberships.updateRole(id, role),
    onSuccess: invalidate,
  });
}

/** Invitaciones pendientes del workspace activo (a quién se invitó y no entró). */
export function useWorkspaceInvitations() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).workspaceInvitations(),
    queryFn: () => res.workspaceInvitations.list(),
    enabled: !!ws,
  });
}

export function useCancelWorkspaceInvitation() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => res.workspaceInvitations.cancel(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.ws(ws).workspaceInvitations() }),
  });
}

export function useResendWorkspaceInvitation() {
  return useMutation({
    mutationFn: (id: string) => res.workspaceInvitations.resend(id),
  });
}

/**
 * Salir del workspace activo. Antes de refrescar la lista se cambia a otro
 * workspace: si no, `setWorkspaces` elegiría el primero de la lista, que
 * puede no ser el que el usuario esperaba (ni el más usado).
 */
export function useLeaveWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nextActiveId }: { nextActiveId: string }) =>
      res.memberships.leave().then(() => nextActiveId),
    onSuccess: async (nextActiveId) => {
      track('workspace_left');
      useWorkspaceStore.getState().setActiveId(nextActiveId);
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

export function useRemoveMembership() {
  const invalidate = useInvalidateWorkspace();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => res.memberships.remove(id),
    onSuccess: async () => {
      invalidate();
      await qc.invalidateQueries({ queryKey: qk.workspaces() });
    },
  });
}

// --- preferencias de notificaciones (por usuario, no por workspace) ----
export function useNotificationPreferences() {
  return useQuery({
    queryKey: qk.notificationPreferences(),
    queryFn: res.notificationPreferences.get,
  });
}

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  const key = qk.notificationPreferences();
  return useMutation({
    mutationFn: (input: Partial<NotificationPreferences>) =>
      res.notificationPreferences.update(input),
    // UI optimista: los switches de esta pantalla deben sentirse instantáneos
    // (antes tardaban lo que tardara el POST). Si el guardado falla, se
    // revierte al valor previo.
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<NotificationPreferences>(key);
      if (previous) qc.setQueryData(key, { ...previous, ...input });
      return { previous };
    },
    onError: (_err, _input, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSuccess: (data) => qc.setQueryData(key, data),
  });
}

// --- centro de notificaciones (por usuario, no por workspace) ---------
export function useNotifications() {
  return useQuery({
    queryKey: qk.notifications(),
    queryFn: res.notifications.list,
  });
}

/** El contador de la campanita del header -- se repolla cada minuto (única
 * query de toda la app que lo hace) porque, a diferencia del resto, tiene
 * que sentirse "vivo" sin depender de que el usuario dispare un refetch
 * navegando a algún lado: vive montado en casi todas las pantallas. */
export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: qk.unreadNotificationCount(),
    queryFn: res.notifications.unreadCount,
    refetchInterval: 60_000,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => res.notifications.markRead(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.notifications() });
      await qc.invalidateQueries({ queryKey: qk.unreadNotificationCount() });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => res.notifications.markAllRead(),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.notifications() });
      await qc.invalidateQueries({ queryKey: qk.unreadNotificationCount() });
    },
  });
}

// --- pagos y suscripciones (por usuario, no por workspace) ------------
/** Catálogo de planes + precios activos -- alimenta la pantalla de Pro sin
 * hardcodear nombre, límites ni precio en el cliente. */
export function usePlans() {
  return useQuery({
    queryKey: qk.plans(),
    queryFn: res.plans.list,
    staleTime: 5 * 60 * 1000,
  });
}

/** Plan efectivo del usuario autenticado + su suscripción vigente. */
export function useMyPlan() {
  return useQuery({
    queryKey: qk.myPlan(),
    queryFn: res.billing.me,
  });
}

/**
 * `true`/`false` una vez resuelto el plan, `undefined` mientras carga --
 * para gatear un fragmento de UI (no una pantalla entera, ver
 * `ProFeatureGate`) sin arriesgar un parpadeo de contenido Pro antes de
 * saber si corresponde. Mismo criterio "fail-open" que `ProFeatureGate`
 * si no hay plan resuelto.
 */
export function useHasFeature(feature: FeatureKey): boolean | undefined {
  const myPlan = useMyPlan();
  if (myPlan.isLoading) return undefined;
  const plan = myPlan.data?.plan;
  return plan ? Boolean(plan.features[feature]) : true;
}

// --- interruptores de módulos (kill switch manual) ----------------------
/**
 * Qué módulos están apagados a mano desde el admin ahora mismo (ver
 * `apps.common.models.ModuleFlag`), aparte de si el plan los paga. `staleTime`
 * alto porque es un interruptor de emergencia, no algo que cambie seguido
 * dentro de una sesión.
 */
export function useModuleFlags() {
  return useQuery({
    queryKey: qk.moduleFlags(),
    queryFn: res.moduleFlags.status,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * El mensaje a mostrar si `key` está apagado ahora mismo, o `null` si está
 * habilitado (incluido mientras carga -- más vale mostrar el botón un
 * instante de más que esconderlo por una consulta que todavía no volvió).
 */
export function useModuleDisabled(key: string): string | null {
  const flags = useModuleFlags();
  return flags.data?.disabled[key] ?? null;
}

export function useCheckout() {
  return useMutation({
    mutationFn: (input: res.CheckoutInput) => res.billing.checkout(input),
  });
}

export function useCancelSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => res.billing.cancel(),
    onSuccess: (subscription) => qc.setQueryData(qk.myPlan(), (prev: MyPlan | undefined) =>
      prev ? { ...prev, subscription } : prev,
    ),
  });
}

/** Canjear un código de invitación reemplaza el plan efectivo directo (a
 * diferencia de cancelar, acá `subscription.plan` puede ser distinto del
 * que tenía antes -- por eso no hace merge parcial, pisa los dos campos). */
export function useRedeemPromoCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => res.billing.redeem(code),
    onSuccess: (subscription) =>
      qc.setQueryData(qk.myPlan(), { plan: subscription.plan, subscription }),
  });
}

/** Arrancar una prueba gratis reemplaza el plan efectivo directo, igual que
 * canjear un código -- mismo motivo: el plan puede cambiar del todo. */
export function useStartTrial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => res.billing.startTrial(planId),
    onSuccess: (subscription) => {
      track('trial_started', { plan: subscription.plan.code });
      qc.setQueryData(qk.myPlan(), { plan: subscription.plan, subscription });
    },
  });
}

// --- tokens personales (Atajos de Apple Shortcuts) --------------------
export function usePersonalTokens() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).personalTokens(),
    queryFn: () => res.personalTokens.list(),
    enabled: !!ws,
  });
}

export function useCreatePersonalToken() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ name, walletId }: { name: string; walletId: string }) =>
      res.personalTokens.create(name, walletId),
    onSuccess: invalidate,
  });
}

export function useDeletePersonalToken() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.personalTokens.remove(id),
    onSuccess: invalidate,
  });
}

// --- carteras (wallets) --------------------------------------------
/** Catálogo global de bancos soportados por el importador (no cambia por workspace). */
export function useBankEmailSchemas() {
  return useQuery({
    queryKey: qk.bankEmailSchemas(),
    queryFn: () => res.bankEmailSchemas.list(),
    staleTime: 5 * 60 * 1000,
  });
}

// --- catálogo de lealtad (global; solo lectura acá, se edita en el admin) --
export function useLoyaltyBanks() {
  return useQuery({
    queryKey: qk.loyaltyBanks(),
    queryFn: () => res.loyaltyBanks.list(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useLoyaltyCategoryTypes() {
  return useQuery({
    queryKey: qk.loyaltyCategoryTypes(),
    queryFn: () => res.loyaltyCategoryTypes.list(),
    staleTime: 5 * 60 * 1000,
  });
}

/** Productos de tarjeta (con sus programas y tasas ya anidados) -- para
 * armar el selector Banco -> Producto al editar una tarjeta. */
export function useCardProducts() {
  return useQuery({
    queryKey: qk.cardProducts(),
    queryFn: () => res.cardProducts.list(),
    staleTime: 5 * 60 * 1000,
  });
}

/** Comercios conocidos del catálogo de lealtad: sirven para reconocerlos en la
 * descripción del gasto y mostrar el beneficio que la tarjeta da en ese
 * comercio (ver `lib/loyaltyRate.ts`). Catálogo global y casi estático. */
export function useLoyaltyMerchants() {
  return useQuery({
    queryKey: qk.loyaltyMerchants(),
    queryFn: () => res.loyaltyMerchants.list(),
    staleTime: 30 * 60 * 1000,
  });
}

/** Saldo de puntos por cartera + cashback ganado / descuento ahorrado en el
 * período (ambas fechas opcionales). */
export function useLoyaltySummary(
  range?: { date_after?: string; date_before?: string },
  enabled = true,
) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).loyaltySummary(range),
    queryFn: () => res.loyaltyEarnings.summary(range),
    enabled: !!ws && enabled,
  });
}

/** Canjes y ajustes de una tarjeta (el libro de recompensas). */
export function useLoyaltyMovements(wallet: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).loyaltyMovements(wallet),
    queryFn: () => res.loyaltyMovements.list({ wallet }),
    enabled: !!ws && !!wallet,
  });
}

/** Lo que ganó cada compra de una tarjeta. */
export function useLoyaltyEarnings(wallet: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).loyaltyEarnings(wallet),
    queryFn: () => res.loyaltyEarnings.list({ wallet }),
    enabled: !!ws && !!wallet,
  });
}

// Canjear/ajustar cambia el disponible, la lista de movimientos y, si se deposita, las
// transacciones y el saldo de una cartera: se invalida todo el workspace.
export function useCreateLoyaltyMovement() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: LoyaltyMovementInput) => res.loyaltyMovements.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateLoyaltyMovement() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { quantity?: string; date?: string; note?: string } }) =>
      res.loyaltyMovements.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteLoyaltyMovement() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.loyaltyMovements.remove(id),
    onSuccess: invalidate,
  });
}

export function useWallets(params?: res.WalletListParams) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).wallets(params),
    queryFn: () => res.wallets.list(params),
    enabled: !!ws,
    select: useCallback((data: Wallet[]) => (unsent ? data.map((w) => walletWithUnsent(w, unsent)) : data), [unsent]),
  });
}

export function useWallet(id: string | undefined) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).wallet(id ?? ''),
    queryFn: () => res.wallets.get(id!),
    enabled: !!ws && !!id,
    select: useCallback((data: Wallet) => walletWithUnsent(data, unsent), [unsent]),
  });
}

export function useCreateWallet() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: WalletInput) => res.wallets.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateWallet() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<WalletInput> }) =>
      res.wallets.update(id, input),
    onSuccess: invalidate,
  });
}

/** Solo tiene sentido en una meta de ahorro -- el caller pasa `enabled`
 * (típicamente `purpose === 'savings' && !!goal_amount`) para no pegarle a
 * un 404 en cualquier otra cartera. */
export function useGoalProjection(id: string | undefined, enabled: boolean) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletProjection(id ?? ''),
    queryFn: () => res.wallets.projection(id!),
    enabled: !!ws && !!id && enabled,
  });
}

/** Solo tiene sentido en una cartera de ahorro con tasa configurada -- el
 * caller pasa `enabled` (típicamente `purpose === 'savings' &&
 * !!savings_interest_rate`) para no pegarle a un 404 en cualquier otra
 * cartera. `year`/`month` por defecto el mes en curso. */
export function useSavingsInterestProjection(
  id: string | undefined,
  enabled: boolean,
  year?: number,
  month?: number
) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletInterestProjection(id ?? '', year, month),
    queryFn: () => res.wallets.interestProjection(id!, year, month),
    enabled: !!ws && !!id && enabled,
  });
}

/** Estado de cuenta de una tarjeta de crédito a `asOf` (hoy si se omite). */
export function useCreditCardStatement(id: string | undefined, asOf?: string) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletStatement(id ?? '', asOf),
    queryFn: () => res.wallets.statement(id!, asOf),
    enabled: !!ws && !!id,
  });
}

/** Últimos estados por corte de una tarjeta + lo que ya va al próximo. */
export function useStatementCycles(id: string | undefined, count = 6) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletStatementCycles(id ?? '', count),
    queryFn: () => res.wallets.statementCycles(id!, count),
    enabled: !!ws && !!id,
  });
}

/** `balance` es lo que dice el banco; vacío = todavía no lo escribió. */
export function useReconcile(id: string | undefined, balance: string) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletReconcile(id ?? '', balance),
    queryFn: () => res.wallets.reconcile(id!, balance),
    enabled: !!ws && !!id && balance !== '',
  });
}

/** Extracto de una cartera entre dos fechas (+ el período anterior). */
export function useWalletPeriodSummary(id: string | undefined, from: string, to: string) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).walletPeriodSummary(id ?? '', from, to),
    queryFn: () => res.wallets.periodSummary(id!, from, to),
    enabled: !!ws && !!id,
    placeholderData: keepPreviousData,
    select: useCallback((data: WalletPeriodSummary) => periodWithUnsent(data, unsent, id ?? ''), [unsent, id]),
  });
}

/** Cuánto se gastó con cada plástico de una cartera entre dos fechas. */
export function useWalletCardSpending(id: string | undefined, from: string, to: string) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletCardSpending(id ?? '', from, to),
    queryFn: () => res.wallets.cardSpending(id!, from, to),
    enabled: !!ws && !!id,
    placeholderData: keepPreviousData,
  });
}

/** Estado de cuenta de todas las tarjetas de crédito del workspace, a hoy. */
export function useCreditCardStatements(enabled = true) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletStatements(),
    queryFn: () => res.wallets.statements(),
    enabled: !!ws && enabled,
  });
}

/** «¿Cuánto pago hoy?» de cada tarjeta, por id de cartera -- para la fila
 * de Carteras y el Resumen. Vacío (sin pedir nada) en un plan sin estado de
 * cuenta: ahí se sigue mostrando el saldo de siempre. */
export function useCardGuidanceMap(): Map<string, CreditCardStatementSummary> {
  const has = useHasFeature('statements');
  const q = useCreditCardStatements(has === true);
  return useMemo(() => new Map((q.data ?? []).map((s) => [s.wallet_id, s])), [q.data]);
}

export function useDeleteWallet() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.wallets.remove(id),
    onSuccess: invalidate,
  });
}

export function useArchiveWallet() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.wallets.archive(id),
    onSuccess: invalidate,
  });
}

export function useUnarchiveWallet() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.wallets.unarchive(id),
    onSuccess: invalidate,
  });
}

export function useSplitWallet() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => res.wallets.split(id, name),
    onSuccess: invalidate,
  });
}

export function useReorderWallets() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (ids: string[]) => res.wallets.reorder(ids),
    onSuccess: invalidate,
    // Si falla, refetch igual: es lo que hace que `DragList` (que ya
    // reordenó de forma optimista/local al soltar) vuelva al orden real del
    // servidor en vez de quedarse mostrando un orden que no se guardó.
    onError: invalidate,
  });
}

export function useCategories() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).categories(),
    queryFn: res.categories.list,
    enabled: !!ws,
  });
}

export function useCreateCategory() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: CategoryInput) => res.categories.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateCategory() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CategoryInput> }) =>
      res.categories.update(id, input),
    onSuccess: invalidate,
  });
}

/** Pone en cero lo acumulado (provisión) de una categoría. */
export function useResetCategoryProvision() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.categories.resetProvision(id),
    onSuccess: invalidate,
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.categories.remove(id),
    onSuccess: invalidate,
  });
}

export function useDeletedCategories() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).categoriesDeleted(),
    queryFn: res.categories.deleted,
    enabled: !!ws,
  });
}

export function useRestoreCategory() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.categories.restore(id),
    onSuccess: invalidate,
  });
}

export function useHardDeleteCategory() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.categories.purge(id),
    onSuccess: invalidate,
  });
}

export function useReorderCategories() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (ids: string[]) => res.categories.reorder(ids),
    onSuccess: invalidate,
    // Ver comentario en `useReorderWallets`: si falla, refetch igual para
    // que `DragList` vuelva al orden real del servidor.
    onError: invalidate,
  });
}

// --- etiquetas (tags) --------------------------------------------------
export function useTags() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).tags(),
    queryFn: res.tags.list,
    enabled: !!ws,
  });
}

/** Ingresos/gastos/cantidad acumulados por etiqueta -- "cuánto llevo gastado
 * en el viaje X" sin importar en qué categoría cayó cada gasto. */
export function useTagSummary() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).tagSummary(),
    queryFn: res.tags.summary,
    enabled: !!ws,
  });
}

export function useCreateTag() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (name: string) => res.tags.create(name),
    onSuccess: invalidate,
  });
}

export function useUpdateTag() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => res.tags.update(id, name),
    onSuccess: invalidate,
  });
}

export function useDeleteTag() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.tags.remove(id),
    onSuccess: invalidate,
  });
}

// --- reglas por comercio ---------------------------------------------
export function useMerchantRules() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).merchantRules(),
    queryFn: res.merchantRules.list,
    enabled: !!ws,
  });
}

/** Sin `id` crea; con `id` edita. */
export function useSaveMerchantRule() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: MerchantRuleInput }) =>
      id ? res.merchantRules.update(id, input) : res.merchantRules.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteMerchantRule() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.merchantRules.remove(id),
    onSuccess: invalidate,
  });
}

// --- transacciones ---------------------------------------------------
/** `enabled: false` deja la consulta quieta (sin pedir nada) -- para una pantalla que
 * alterna entre dos modos y sólo necesita una de las listas a la vez. */
interface ListOptions {
  enabled?: boolean;
}

export function useTransactions(
  params: res.TransactionListParams = {},
  { enabled = true }: ListOptions = {},
) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).transactions(params),
    queryFn: () => res.transactions.list(params),
    enabled: !!ws && enabled,
    select: (data) => listWithUnsent(data, unsent, params),
  });
}

/** Tamaño de página de las listas con scroll infinito. */
export const TRANSACTIONS_PAGE_SIZE = 50;

/**
 * Lista paginada (scroll infinito): sólo baja la primera página y pide más al
 * llegar al final. Para pantallas que muestran un historial largo; las que
 * necesitan TODO el conjunto (exportar, agregados de un periodo) siguen con
 * `useTransactions`. Los totales no se suman de lo cargado: usar
 * `useTransactionTotals` con los mismos filtros.
 */
export function useInfiniteTransactions(
  params: res.TransactionListParams = {},
  { enabled = true }: ListOptions = {},
) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useInfiniteQuery({
    queryKey: qk.ws(ws).transactionsPaged(params),
    queryFn: ({ pageParam }) =>
      res.transactions.page({ ...params, limit: TRANSACTIONS_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.next ? pages.length * TRANSACTIONS_PAGE_SIZE : undefined,
    enabled: !!ws && enabled,
    select: (data) => (unsent ? { ...data, pages: pagesWithUnsent(data.pages, unsent, params) } : data),
  });
}

/** Ingresos/gastos por moneda de lo que cumple el filtro, calculados en el servidor. */
export function useTransactionTotals(
  params: res.TransactionListParams = {},
  { enabled = true }: ListOptions = {},
) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).transactionTotals(params),
    queryFn: () => res.transactions.totals(params),
    enabled: !!ws && enabled,
    select: (data) => totalsWithUnsent(data, unsent, params),
  });
}

/** Cantidad + desglose por categoría de lo que cumple el filtro (servidor). */
export function useTransactionBreakdown(
  params: res.TransactionListParams = {},
  { enabled = true }: ListOptions = {},
) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).transactionBreakdown(params),
    queryFn: () => res.transactions.breakdown(params),
    enabled: !!ws && enabled,
  });
}

export function useTransaction(id: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).transaction(id ?? ''),
    queryFn: () => res.transactions.get(id!),
    enabled: !!ws && !!id,
  });
}

export function useCreateTransaction() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: TransactionInput) => res.transactions.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateTransaction() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<TransactionInput> }) =>
      res.transactions.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.transactions.remove(id),
    onSuccess: invalidate,
  });
}

export function useUploadReceipt() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: { uri: string; name: string; type: string } }) =>
      res.transactions.uploadReceipt(id, file),
    onSuccess: invalidate,
  });
}

export function useRemoveReceipt() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.transactions.removeReceipt(id),
    onSuccess: invalidate,
  });
}

/** Recibo (foto o PDF) como data URI, lista para `<Image source={{uri}}>`
 * cuando es una imagen (ver `contentType` para decidir cómo mostrarlo -- un
 * PDF no se puede dibujar así). El endpoint exige el mismo auth que el resto
 * del API, así que no se puede apuntar un <Image>/link directo a la URL —
 * se trae por axios (que ya manda los headers) y se arma el data URI acá. */
export function useReceiptImage(id: string | undefined, hasReceipt: boolean) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).receiptImage(id ?? ''),
    queryFn: async () => {
      const { data, contentType } = await res.transactions.getReceiptBlob(id!);
      const base64 = encodeBase64(new Uint8Array(data));
      return { uri: `data:${contentType};base64,${base64}`, base64, contentType };
    },
    enabled: !!ws && !!id && hasReceipt,
    staleTime: Infinity,
  });
}

export function useSplitTransaction() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, parts }: { id: string; parts: TransactionSplitPart[] }) =>
      res.transactions.split(id, parts),
    onSuccess: invalidate,
  });
}

/** Crea la transacción de ingreso que devuelve la plata de un gasto -- igual
 * que cualquier alta de transacción, invalida todo el workspace (mueve el
 * saldo de una cartera real, no sólo un flag). */
export function useRegisterRefund() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RegisterRefundInput }) =>
      res.transactions.registerRefund(id, input),
    onSuccess: invalidate,
  });
}

// --- dividir transacciones entre personas -----------------------------
export function usePeople() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).people(),
    queryFn: () => res.people.list(),
    enabled: !!ws,
  });
}

export function useCreatePerson() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => res.people.create(name),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.ws(ws).people() }),
  });
}

export function useSplitTransactionPeople() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SplitPeopleInput }) =>
      res.transactions.splitPeople(id, input),
    onSuccess: invalidate,
  });
}

export function useSettleShare() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, shareId, isSettled }: { id: string; shareId: string; isSettled: boolean }) =>
      res.transactions.settleShare(id, shareId, isSettled),
    onSuccess: invalidate,
  });
}

export function usePersonBalances() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).personBalances(),
    queryFn: () => res.transactions.balances(),
    enabled: !!ws,
  });
}

export function useSettleBalance() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ fromPersonId, toPersonId }: { fromPersonId: string; toPersonId: string }) =>
      res.transactions.settleBalance(fromPersonId, toPersonId),
    onSuccess: (balances) => qc.setQueryData(qk.ws(ws).personBalances(), balances),
  });
}

export function useDeletePerson() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => res.people.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.ws(ws).people() }),
  });
}

/** Chequeo puntual (no un hook de React Query -- se llama a mano justo
 * antes de guardar, ver TransactionForm) de si ya existe una transacción
 * parecida, para avisar sin bloquear el alta manual. */
export function checkDuplicateTransaction(params: {
  wallet: string;
  amount: Money;
  date: string;
  exclude?: string;
}) {
  return res.transactions.checkDuplicate(params);
}

/** Bytes del .xlsx de la plantilla (para descargarlo). No cachea: cada
 * llamada trae las carteras/categorías tal como están ahora. */
export function useImportTemplate() {
  return useMutation({
    mutationFn: () => res.transactions.importTemplate(),
  });
}

/** Sube la plantilla llena y crea todo lo que se pueda -- ver
 * `TransactionImportResult`. Invalida el workspace igual si hubo errores
 * parciales: lo que sí se creó ya afecta saldos/reportes. */
export function useImportTransactionsXlsx() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (file: PickedUpload) => res.transactions.importXlsx(file),
    onSuccess: invalidate,
  });
}

// --- presupuestos --------------------------------------------------
/** `periodStart` (default: el período actual del workspace activo, ver
 * `budget_period`): el inicio exacto del período a listar. */
export function useCategoryBudgets(periodStart?: ISODate) {
  const ws = useActiveWs();
  const currentPeriodStart = useCurrentBudgetPeriodStart();
  const start = periodStart ?? currentPeriodStart;
  return useQuery({
    queryKey: qk.ws(ws).categoryBudgets(start),
    queryFn: () => res.categoryBudgets.list({ period_start: start }),
    enabled: !!ws,
  });
}

export function useCreateCategoryBudget() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: CategoryBudgetInput) => res.categoryBudgets.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateCategoryBudget() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CategoryBudgetInput> }) =>
      res.categoryBudgets.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCategoryBudget() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.categoryBudgets.remove(id),
    onSuccess: invalidate,
  });
}

/** Fija el presupuesto del mes y lo propaga a los meses futuros (ver tipo
 * `SetForwardBudgetResult`); el histórico de meses anteriores no se toca. */
export function useSetForwardCategoryBudget() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: SetForwardBudgetInput) => res.categoryBudgets.setForward(input),
    onSuccess: invalidate,
  });
}

export function useCoverBudget() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: CoverBudgetInput) => res.categoryBudgets.cover(input),
    onSuccess: invalidate,
  });
}

// --- recurrentes -------------------------------------------------
export function useRecurringExpenses() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).recurringExpenses(),
    queryFn: res.recurringExpenses.list,
    enabled: !!ws,
  });
}

export function useRecurringExpense(id: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).recurringExpense(id ?? ''),
    queryFn: () => res.recurringExpenses.get(id!),
    enabled: !!ws && !!id,
  });
}

export function useCreateRecurringExpense() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: RecurringExpenseInput) => res.recurringExpenses.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateRecurringExpense() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<RecurringExpenseInput> }) =>
      res.recurringExpenses.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteRecurringExpense() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.recurringExpenses.remove(id),
    onSuccess: invalidate,
  });
}

export function useRecurringSuggestions() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).recurringSuggestions(),
    queryFn: res.recurringExpenses.suggestions,
    enabled: !!ws,
  });
}

export function useDismissRecurringSuggestion() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ category, wallet, amount }: { category: string; wallet: string; amount: string }) =>
      res.recurringExpenses.dismissSuggestion(category, wallet, amount),
    onSuccess: invalidate,
  });
}

// --- compras a plazo (cuotas) -----------------------------------
export function useInstallments() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).installments(),
    queryFn: res.installments.list,
    enabled: !!ws,
  });
}

export function useInstallment(id: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).installment(id ?? ''),
    queryFn: () => res.installments.get(id!),
    enabled: !!ws && !!id,
  });
}

export function useCreateInstallment() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: InstallmentPurchaseInput) => res.installments.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateInstallment() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<InstallmentPurchaseInput> }) =>
      res.installments.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteInstallment() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.installments.remove(id),
    onSuccess: invalidate,
  });
}

// --- snapshots ----------------------------------------------------
export function useMonthlySnapshots() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).monthlySnapshots(),
    queryFn: res.monthlySnapshots.list,
    enabled: !!ws,
  });
}

// --- bandeja de importación bancaria por correo -----------------------
export function useEmailImportLogs(status?: EmailImportStatus) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).emailImportLogs(status),
    queryFn: () => res.emailImportLogs.list(status),
    enabled: !!ws,
  });
}

export function useEmailImportLog(id: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).emailImportLog(id ?? ''),
    queryFn: () => res.emailImportLogs.get(id!),
    enabled: !!ws && !!id,
  });
}

export function useConfirmEmailImport() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ConfirmEmailImportInput }) =>
      res.emailImportLogs.confirm(id, input),
    onSuccess: invalidate,
  });
}

export function useConfirmManyImports() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (items: ConfirmManyItem[]) => res.emailImportLogs.confirmMany(items),
    onSuccess: invalidate,
  });
}

export function useRejectEmailImport() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.emailImportLogs.reject(id),
    onSuccess: invalidate,
  });
}

export function useUndoEmailImport() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => res.emailImportLogs.undo(id),
    onSuccess: invalidate,
  });
}

export function useClearFailedEmailImports() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: () => res.emailImportLogs.clearFailed(),
    onSuccess: invalidate,
  });
}

// --- reportes ---------------------------------------------------
/**
 * `options.enabled`: además de `!!ws`, para que un caller que ya sabe que el
 * plan no tiene la feature `net_worth` (ver `useHasFeature`) no dispare el
 * pedido para nada -- el backend lo rechazaría igual (`NetWorthView`), pero
 * evitarlo ahorra un round-trip perdido en cada carga del dashboard.
 */
export function useNetWorth(options?: { enabled?: boolean }) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).reportNetWorth(),
    queryFn: res.reports.netWorth,
    enabled: !!ws && (options?.enabled ?? true),
    select: useCallback((data: NetWorthBreakdown) => netWorthWithUnsent(data, unsent), [unsent]),
  });
}

export function useDashboardSummary() {
  const ws = useActiveWs();
  const unsent = useUnsent();
  return useQuery({
    queryKey: qk.ws(ws).reportSummary(),
    queryFn: res.reports.summary,
    enabled: !!ws,
    select: useCallback((data: DashboardSummary) => summaryWithUnsent(data, unsent), [unsent]),
  });
}

/** `periodStart` (default: el período actual del workspace activo). */
export function useBudgetReport(periodStart?: ISODate) {
  const ws = useActiveWs();
  const unsent = useUnsent();
  const currentPeriodStart = useCurrentBudgetPeriodStart();
  const start = periodStart ?? currentPeriodStart;
  return useQuery({
    queryKey: qk.ws(ws).reportBudget(start),
    queryFn: () => res.reports.budget({ period_start: start }),
    enabled: !!ws,
    select: useCallback((data: BudgetReport) => budgetWithUnsent(data, unsent), [unsent]),
  });
}

export function useCashflow(months = 6) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportCashflow(months),
    queryFn: () => res.reports.cashflow(months),
    enabled: !!ws,
  });
}

export function useCategoryTrends(months = 6) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportCategoryTrends(months),
    queryFn: () => res.reports.categoryTrends(months),
    enabled: !!ws,
  });
}

/** Recurrentes, cuotas, pago de tarjeta y vencimiento de deuda próximos
 * (default: hoy → fin de mes; acepta cualquier rango, no sólo hacia
 * adelante -- lo usa también el calendario financiero). */
export function useScheduled(range?: { since?: string; until?: string }) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportScheduled(range),
    queryFn: () => res.reports.scheduled(range),
    enabled: !!ws,
  });
}

/** Gasto del mes por miembro. Sólo vale la pena pedirlo en un presupuesto
 * compartido: el caller pasa `enabled`. */
export function useMemberSpending(year: number, month: number, enabled = true) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportMembers(year, month),
    queryFn: () => res.reports.members({ year, month }),
    enabled: !!ws && enabled,
  });
}

/** "¿Me alcanza?". `amount` vacío o en cero = no consulta. */
export function useCanAfford(amount: string, category?: string) {
  const ws = useActiveWs();
  const valid = Number(amount) > 0;
  return useQuery({
    queryKey: qk.ws(ws).reportCanAfford(amount, category),
    queryFn: () => res.reports.canAfford({ amount, ...(category && { category }) }),
    enabled: !!ws && valid,
    placeholderData: (prev) => prev,
  });
}

export function usePeriodReview(periodStart?: ISODate, enabled = true) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportPeriodReview(periodStart),
    queryFn: () => res.reports.periodReview(periodStart),
    enabled: !!ws && enabled,
  });
}

export function useEmergencyFund() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportEmergencyFund(),
    queryFn: res.reports.emergencyFund,
    enabled: !!ws,
  });
}

export function useYearReview(year: number) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportYearReview(year),
    queryFn: () => res.reports.yearReview(year),
    enabled: !!ws,
  });
}

export function useFixedCosts() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportFixedCosts(),
    queryFn: res.reports.fixedCosts,
    enabled: !!ws,
  });
}

export function useDebtPlan(extra: string) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportDebtPlan(extra),
    queryFn: () => res.reports.debtPlan(extra),
    enabled: !!ws,
    placeholderData: (prev) => prev,
  });
}

export function useActiveDebtPlan() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportActiveDebtPlan(),
    queryFn: res.reports.activeDebtPlan,
    enabled: !!ws,
  });
}

export function useFollowDebtPlan() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({ mutationFn: res.reports.followDebtPlan, onSuccess: invalidate });
}

export function useRetargetDebtPlan() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({ mutationFn: res.reports.retargetDebtPlan, onSuccess: invalidate });
}

export function useLeaveDebtPlan() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({ mutationFn: res.reports.leaveDebtPlan, onSuccess: invalidate });
}

export function useMoveSurplus() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({ mutationFn: res.reports.moveSurplus, onSuccess: invalidate });
}

export function useDailyBalance(enabled = true) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportDailyBalance(),
    queryFn: res.reports.dailyBalance,
    enabled: !!ws && enabled,
  });
}

export function useSplitIncome(amount: string) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportSplitIncome(amount),
    queryFn: () => res.reports.splitIncome(amount),
    enabled: !!ws && Number(amount) > 0,
  });
}

export function useApplySplit() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({ mutationFn: res.reports.applySplit, onSuccess: invalidate });
}

export function useSetReserve() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      res.recurringExpenses.reserve(id, enabled),
    onSuccess: invalidate,
  });
}

export function useMonthForecast() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportForecast(),
    queryFn: res.reports.forecast,
    enabled: !!ws,
  });
}

export function useSavingsPlan() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).reportSavingsPlan(),
    queryFn: res.reports.savingsPlan,
    enabled: !!ws,
  });
}

export function useGoalContributions(id: string | undefined, enabled: boolean) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).walletContributions(id ?? ''),
    queryFn: () => res.wallets.contributions(id!),
    enabled: !!ws && !!id && enabled,
  });
}

// --- soporte (reportar errores, consultas, sugerencias) -----------------
export function useSupportTickets(params: res.SupportTicketListParams = {}) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).supportTickets(params),
    queryFn: () => res.supportTickets.list(params),
    enabled: !!ws,
  });
}

export function useSupportTicket(id: string | undefined) {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).supportTicket(id ?? ''),
    queryFn: () => res.supportTickets.get(id!),
    enabled: !!ws && !!id,
  });
}

export function useCreateSupportTicket() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SupportTicketInput) => res.supportTickets.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.ws(ws).supportTickets() }),
  });
}

export function useReplySupportTicket() {
  const ws = useActiveWs();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, message }: { id: string; message: string }) =>
      res.supportTickets.reply(id, message),
    onSuccess: (ticket) => {
      qc.invalidateQueries({ queryKey: qk.ws(ws).supportTickets() });
      qc.setQueryData(qk.ws(ws).supportTicket(ticket.id), ticket);
    },
  });
}

// --- gamificación (racha, badges) ---------------------------------------
/** Racha actual/máxima sin gasto fuera de presupuesto, fines de semana sin
 * gastos, % de ahorro del mes en curso y estado de cada badge. De paso el
 * backend otorga cualquier badge nuevo que ya se haya ganado. */
export function useGamificationSummary() {
  const ws = useActiveWs();
  return useQuery({
    queryKey: qk.ws(ws).gamificationSummary(),
    queryFn: () => res.gamification.summary(),
    enabled: !!ws,
  });
}

// --- IA (disponibilidad y cuota) ----------------------------------------
/**
 * Si la IA está disponible en esta instalación y cuánta cuota le queda al
 * usuario este mes. **Es el único lugar que se pregunta eso**: todas las
 * entradas de IA de la app cuelgan de acá, así que sin `GEMINI_API_KEY` en el
 * backend simplemente no aparecen, en vez de aparecer y fallar al tocarlas
 * (mismo patrón que `vapidPublicKey` con los push).
 *
 * `staleTime` alto porque la respuesta casi no cambia dentro de una sesión: el
 * `enabled` es fijo por instalación y los contadores se refrescan solos al
 * invalidar la key después de cada operación de IA.
 */
export function useAIStatus() {
  return useQuery({
    queryKey: qk.aiStatus(),
    queryFn: () => res.ai.status(),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Manda un recibo a leer y devuelve la candidata. No crea nada: el alta y la
 * subida del archivo siguen pasando por los endpoints de siempre cuando el
 * usuario confirma (ver `TransactionForm`).
 *
 * Invalida `aiStatus` porque cada escaneo gasta una unidad de la cuota del
 * mes, y el contador que se le muestra al usuario tiene que reflejarlo al
 * toque — si no, la primera noticia de que se acabó es un 429.
 */
export function useScanReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      wallet,
    }: {
      file: { uri: string; name: string; type: string };
      wallet?: string | null;
    }) => res.ai.scanReceipt(file, wallet),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.aiStatus() }),
  });
}

/** Lee un estado de cuenta. No crea nada; gasta de la misma cuota que los recibos. */
export function useScanStatement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      wallet,
    }: {
      file: { uri: string; name: string; type: string };
      wallet?: string | null;
    }) => res.ai.scanStatement(file, wallet),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.aiStatus() }),
  });
}

/** Crea de una vez lo que el usuario confirmó de un estado de cuenta: la
 * cartera (si es nueva) y sus movimientos. Invalida una sola vez al final. */
export function useImportStatement() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({
      wallet,
      transactions,
      onProgress,
    }: {
      wallet: WalletInput | string;
      transactions: TransactionInput[];
      onProgress?: (done: number, total: number) => void;
    }) => {
      const walletId = typeof wallet === 'string' ? wallet : (await res.wallets.create(wallet)).id;
      const failed: { index: number; message: string }[] = [];
      for (let i = 0; i < transactions.length; i++) {
        try {
          await res.transactions.create({ ...transactions[i], wallet: walletId });
        } catch (err) {
          failed.push({ index: i, message: err instanceof Error ? err.message : 'Error' });
        }
        onProgress?.(i + 1, transactions.length);
      }
      return { walletId, created: transactions.length - failed.length, failed };
    },
    onSettled: invalidate,
  });
}

/** Manda una frase a parsear. Igual que `useScanReceipt`: no crea nada, y
 * invalida `aiStatus` porque gasta una unidad de la cuota de parseos. */
export function useParseText() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ text, wallet }: { text: string; wallet?: string | null }) =>
      res.ai.parseText(text, wallet),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.aiStatus() }),
  });
}

/** Igual que `useParseText` pero desde un dictado. Comparte la misma cuota
 * (`parse`) -- por eso invalida la misma key. */
export function useParseVoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      wallet,
    }: {
      file: { uri: string; name: string; type: string };
      wallet?: string | null;
    }) => res.ai.parseVoice(file, wallet),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.aiStatus() }),
  });
}

/** Una pregunta del chat de finanzas. Invalida `aiStatus` porque gasta una
 * unidad de la cuota de chats del mes. */
export function useAskChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (question: string) => res.ai.chat(question),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.aiStatus() }),
  });
}
