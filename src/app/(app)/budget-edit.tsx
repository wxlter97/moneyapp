import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import {
  useBudgetReport,
  useCategories,
  useCategoryBudgets,
  useDeleteCategoryBudget,
  useRecalculateProvisions,
  useResetProvisions,
  useSetBudgetPeriod,
  useSetWeekStartDay,
  useSetRolloverSurplus,
  useSetForwardCategoryBudget,
} from '@/api/queries';
import { errorMessage } from '@/api/errors';
import type { BudgetPeriod, Category, ISODate, ProvisionChange } from '@/api/types';
import { FormScroll } from '@/components/ui/FormScroll';
import { useKeyboardDone } from '@/components/ui/KeyboardDone';
import { Button } from '@/components/ui/Button';
import { CategoryAvatar } from '@/components/ui/CategoryAvatar';
import { Icon } from '@/components/ui/Icon';
import { dismissModal, ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { Select } from '@/components/ui/Select';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { haptics } from '@/lib/haptics';
import { toast } from '@/store/snackbar';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';
import { todayISO } from '@/lib/date';
import { BUDGET_PERIOD_OPTIONS, WEEK_START_OPTIONS, periodLabel, periodStart } from '@/lib/periods';
import { toNumber } from '@/lib/money';
import { useWorkspaceStore } from '@/store/workspace';

function parseAmount(raw: string): number {
  const n = Number(raw.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export default function BudgetEditScreen() {
  const params = useLocalSearchParams<{ period_start?: string }>();
  const activeWorkspace = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));
  const budgetPeriod = activeWorkspace?.budget_period ?? 'monthly';
  const weekStart = activeWorkspace?.week_start_day ?? 0;
  const start: ISODate = useMemo(
    () => params.period_start || periodStart(todayISO(), budgetPeriod, weekStart),
    [params.period_start, budgetPeriod, weekStart],
  );

  const categoriesQ = useCategories();
  const budgetsQ = useCategoryBudgets(start);
  const reportQ = useBudgetReport(start);
  const setForward = useSetForwardCategoryBudget();
  const remove = useDeleteCategoryBudget();

  const [draft, setDraft] = useState<Record<string, string>>({});
  const [addedSubcats, setAddedSubcats] = useState<Set<string>>(new Set());
  const [openPickerFor, setOpenPickerFor] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const groups = useMemo(
    () =>
      (categoriesQ.data ?? [])
        .filter((c) => c.type === 'expense' && c.parent === null)
        .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    [categoriesQ.data],
  );

  // Presupuesto vigente por categoría (grupo o subcategoría) para el mes elegido.
  const existingByCat = useMemo(() => {
    // Lo apartado para un pago anual va aparte: así cambiar el monto no se lo lleva.
    const map = new Map<string, { id: string; amount: number; reserved: number }>();
    for (const b of budgetsQ.data ?? []) {
      const reserved = toNumber(b.reserved);
      map.set(b.category, { id: b.id, amount: toNumber(b.amount) - reserved, reserved });
    }
    return map;
  }, [budgetsQ.data]);

  // Gasto real por categoría (para orientar el monto).
  const spentByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of reportQ.data?.groups ?? []) {
      // Un grupo que mezcla ahorro y gasto viene en dos partes.
      if (g.group) map.set(g.group, (map.get(g.group) ?? 0) + toNumber(g.spent));
      for (const r of g.rows) map.set(r.category, toNumber(r.spent));
    }
    return map;
  }, [reportQ.data]);

  const subcatsByGroup = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const c of categoriesQ.data ?? []) {
      if (c.type !== 'expense' || c.parent === null) continue;
      const list = map.get(c.parent) ?? [];
      list.push(c);
      map.set(c.parent, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    }
    return map;
  }, [categoriesQ.data]);

  // Filas visibles: siempre los grupos + las subcategorías que ya tienen
  // presupuesto guardado o que el usuario agregó en esta sesión. Así no
  // mostramos la lista completa de subcategorías de entrada.
  const shownSubcatsByGroup = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const [groupId, subcats] of subcatsByGroup) {
      map.set(
        groupId,
        subcats.filter((s) => existingByCat.has(s.id) || addedSubcats.has(s.id)),
      );
    }
    return map;
  }, [subcatsByGroup, existingByCat, addedSubcats]);

  const allRows = useMemo(() => {
    const rows: Category[] = [];
    for (const g of groups) {
      rows.push(g);
      rows.push(...(shownSubcatsByGroup.get(g.id) ?? []));
    }
    return rows;
  }, [groups, shownSubcatsByGroup]);

  function valueFor(catId: string): string {
    if (catId in draft) return draft[catId];
    const cur = existingByCat.get(catId);
    return cur && (cur.amount > 0 || cur.reserved === 0) ? cur.amount.toFixed(2) : '';
  }

  // Un grupo CON subcategorías no tiene presupuesto propio (ver
  // `CategoryBudgetSerializer`): su monto es siempre la suma de lo que llevan cargado sus subcategorías
  // visibles, en vivo (incluye lo que se está tipeando sin guardar todavía).
  function groupSumFor(groupId: string): number {
    const subcats = shownSubcatsByGroup.get(groupId) ?? [];
    return subcats.reduce((sum, s) => sum + parseAmount(valueFor(s.id)), 0);
  }

  const dirty = useMemo(() => {
    return allRows.some((c) => {
      if (!(c.id in draft)) return false;
      const next = parseAmount(draft[c.id]);
      const cur = existingByCat.get(c.id);
      return next !== (cur?.amount ?? 0);
    });
  }, [draft, allRows, existingByCat]);

  const busy = setForward.isPending || remove.isPending;
  const loading = categoriesQ.isLoading || budgetsQ.isLoading;

  async function onSave() {
    setFormError(null);
    const ops: Promise<unknown>[] = [];
    for (const c of allRows) {
      if (!(c.id in draft)) continue;
      const next = parseAmount(draft[c.id]);
      const cur = existingByCat.get(c.id);
      const reserved = cur?.reserved ?? 0;
      if (next === (cur?.amount ?? 0)) continue;

      if (cur && next <= 0 && reserved === 0) {
        ops.push(remove.mutateAsync(cur.id));
      } else if (next + reserved > 0) {
        ops.push(
          setForward.mutateAsync({
            category: c.id,
            amount: (next + reserved).toFixed(2),
            period_start: start,
          }),
        );
      }
    }
    try {
      await Promise.all(ops);
      toast('Presupuesto guardado.');
      dismissModal();
    } catch (err) {
      setFormError(errorMessage(err, 'No se pudieron guardar los presupuestos.'));
    }
  }

  const isOwner = activeWorkspace?.role === 'owner';

  return (
    <Screen edges={['top', 'bottom']} variant="drawer">
      <ModalHeader title={`Presupuesto · ${periodLabel(start, budgetPeriod)}`} />
      {isOwner ? (
        <>
          <BudgetPeriodRow
            workspaceId={activeWorkspace!.id}
            current={budgetPeriod}
            weekStart={weekStart}
          />
          <RolloverRow
            workspaceId={activeWorkspace!.id}
            enabled={activeWorkspace!.rollover_surplus ?? true}
          />
        </>
      ) : null}
      <View className="flex-1">
        {loading ? (
          <LoadingState />
        ) : categoriesQ.isLoadingError || budgetsQ.isLoadingError ? (
          // Sin esto, un error de carga mostraba el editor vacío: guardar ahí
          // dejaba todos los montos en cero.
          <ErrorState
            error={categoriesQ.error ?? budgetsQ.error}
            onRetry={() => {
              categoriesQ.refetch();
              budgetsQ.refetch();
            }}
          />
        ) : groups.length === 0 ? (
          <Text className="text-text-muted py-6 text-center text-sm">
            Primero creá grupos de gasto en Herramientas → Categorías.
          </Text>
        ) : (
          <>
            <FormScroll
              className="flex-1"
              contentContainerClassName="gap-1 py-2"
            >
              <Text className="text-text-muted px-1 pb-2 text-xs">
                Monto por subcategoría (un grupo con subcategorías muestra la suma de las suyas;
                uno sin subcategorías se presupuesta directo). Se aplica también a los próximos períodos, hasta que edites uno distinto.
                Dejá en blanco (o 0) para quitarlo de este período.
              </Text>
              {groups.map((g) => {
                const shownSubcats = shownSubcatsByGroup.get(g.id) ?? [];
                const availableSubcats = (subcatsByGroup.get(g.id) ?? []).filter(
                  (s) => !existingByCat.has(s.id) && !addedSubcats.has(s.id),
                );
                const groupSum = groupSumFor(g.id);
                // Un grupo SIN subcategorías es su propia unidad: se presupuesta
                // directo (el backend ya lo permite). Con subcategorías, su
                // monto es la suma de las suyas.
                const isLeafGroup = (subcatsByGroup.get(g.id) ?? []).length === 0;
                return (
                  <View key={g.id}>
                    {isLeafGroup ? (
                      <BudgetRow
                        category={g}
                        value={valueFor(g.id)}
                        spent={spentByCat.get(g.id) ?? 0}
                        reserved={existingByCat.get(g.id)?.reserved}
                        onChange={(text) => setDraft((d) => ({ ...d, [g.id]: text }))}
                      />
                    ) : (
                      <BudgetRow
                        category={g}
                        value={groupSum > 0 ? groupSum.toFixed(2) : ''}
                        spent={spentByCat.get(g.id) ?? 0}
                        readOnly
                      />
                    )}
                    {shownSubcats.map((s) => (
                      <BudgetRow
                        key={s.id}
                        category={s}
                        indent
                        value={valueFor(s.id)}
                        spent={spentByCat.get(s.id) ?? 0}
                        reserved={existingByCat.get(s.id)?.reserved}
                        onChange={(text) => setDraft((d) => ({ ...d, [s.id]: text }))}
                        onRemove={() => {
                          setAddedSubcats((set) => {
                            const next = new Set(set);
                            next.delete(s.id);
                            return next;
                          });
                          setDraft((d) => ({ ...d, [s.id]: '0' }));
                        }}
                      />
                    ))}
                    {availableSubcats.length > 0 ? (
                      <AddSubcategoryRow
                        options={availableSubcats}
                        open={openPickerFor === g.id}
                        onToggle={() =>
                          setOpenPickerFor((cur) => (cur === g.id ? null : g.id))
                        }
                        onPick={(catId) => {
                          haptics.selection();
                          setAddedSubcats((set) => new Set(set).add(catId));
                          setOpenPickerFor(null);
                        }}
                      />
                    ) : null}
                  </View>
                );
              })}
            </FormScroll>

            {formError ? (
              <Text className="text-expense px-1 pb-2 text-sm">{formError}</Text>
            ) : null}
            <View className="pb-4 pt-2">
              <Button
                label="Guardar"
                loading={busy}
                disabled={!dirty || busy}
                onPress={onSave}
              />
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}

function BudgetRow({
  category,
  value,
  spent,
  reserved = 0,
  onChange,
  indent = false,
  onRemove,
  readOnly = false,
}: {
  category: Category;
  value: string;
  spent: number;
  /** Lo que además se aparta para un pago que no llega todos los períodos. */
  reserved?: number;
  /** No aplica (y no se muestra el input editable) cuando `readOnly`. */
  onChange?: (text: string) => void;
  indent?: boolean;
  onRemove?: () => void;
  /** El grupo no tiene presupuesto propio: su monto es sólo la suma de sus
   * subcategorías, se muestra pero no se puede tocar. */
  readOnly?: boolean;
}) {
  const { inputAccessoryViewID, doneBar } = useKeyboardDone('decimal-pad');
  const colors = useColors();
  return (
    <View
      className={`flex-row items-center gap-3 border-b border-border/25 py-2.5 ${
        indent ? 'pl-8' : ''
      }`}
    >
      <CategoryAvatar icon={category.icon} color={category.color} size={indent ? 30 : 36} />
      <View className="flex-1">
        <Text
          className="text-text text-base"
          style={{ fontFamily: fonts.semibold }}
          numberOfLines={1}
        >
          {category.name}
          {category.is_savings ? (
            <Text className="text-income text-[11px]"> · meta de ahorro</Text>
          ) : null}
        </Text>
        {spent > 0 ? (
          <Text className="text-text-muted text-[11px]">
            {category.is_savings ? 'ahorrado' : 'gastado'} <Money value={spent} tone="muted" />
          </Text>
        ) : null}
        {reserved > 0 ? (
          <Text className="text-text-muted text-[11px]">
            + <Money value={reserved} tone="muted" /> que apartás
          </Text>
        ) : null}
      </View>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel="Quitar">
          <Icon name="close" size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
      <View
        className={`flex-row items-center gap-1 rounded-xl px-2.5 ${
          readOnly ? '' : 'bg-surface-2'
        }`}
      >
        <Text className="text-text-muted text-sm">$</Text>
        {readOnly ? (
          <Text
            className="text-text-muted h-10 text-right text-base"
            style={{ width: 84, lineHeight: 40 }}
          >
            {value || '0.00'}
          </Text>
        ) : (
          <TextInput
            value={value}
            onChangeText={(t) => onChange?.(t.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            inputAccessoryViewID={inputAccessoryViewID}
            placeholder="0.00"
            placeholderTextColor="#6B7480"
            // Tamaño sin `text-base`: su alto de línea baja el texto en iOS.
            style={{ width: 84, minWidth: 0, fontSize: 16 }}
            className="text-text h-10 text-right"
          />
        )}
        {readOnly ? null : doneBar}
      </View>
    </View>
  );
}

function AddSubcategoryRow({
  options,
  open,
  onToggle,
  onPick,
}: {
  options: Category[];
  open: boolean;
  onToggle: () => void;
  onPick: (id: string) => void;
}) {
  const colors = useColors();
  return (
    <View className="pb-2 pl-8 pt-1">
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        className="flex-row items-center gap-1.5 self-start active:opacity-70"
      >
        <Icon name={open ? 'chevron-up' : 'plus'} size={13} color={colors.primary} />
        <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
          Agregar subcategoría
        </Text>
      </Pressable>
      {open ? (
        <View className="mt-2 overflow-hidden rounded-xl border border-border bg-surface">
          <ScrollView className="max-h-48" nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {options.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => onPick(s.id)}
                className="flex-row items-center gap-2.5 px-3 py-2.5 active:bg-surface-2"
              >
                <CategoryAvatar icon={s.icon} color={s.color} size={24} />
                <Text className="text-text flex-1 text-sm" numberOfLines={1}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** Cadencia del presupuesto (diario/semanal/quincenal/mensual/anual) --
 * global al workspace, no por categoría. Solo el dueño la puede cambiar
 * (ver `WorkspaceSerializer` en el backend). */
function BudgetPeriodRow({
  workspaceId,
  current,
  weekStart,
}: {
  workspaceId: string;
  current: BudgetPeriod;
  weekStart: number;
}) {
  const setBudgetPeriod = useSetBudgetPeriod();
  const setWeekStart = useSetWeekStartDay();
  const [error, setError] = useState<string | null>(null);

  async function onChange(next: string) {
    if (next === current) return;
    setError(null);
    try {
      await setBudgetPeriod.mutateAsync({ id: workspaceId, period: next as BudgetPeriod });
      haptics.success();
    } catch (err) {
      haptics.error();
      setError(errorMessage(err, 'No se pudo cambiar el período.'));
    }
  }

  async function onChangeWeekStart(next: string) {
    if (Number(next) === weekStart) return;
    setError(null);
    try {
      await setWeekStart.mutateAsync({ id: workspaceId, day: Number(next) });
      haptics.success();
    } catch (err) {
      haptics.error();
      setError(errorMessage(err, 'No se pudo cambiar el día de inicio.'));
    }
  }

  return (
    <View className="gap-1.5 pb-2">
      <Select label="Período" value={current} onChange={onChange} options={BUDGET_PERIOD_OPTIONS} />
      {current === 'weekly' ? (
        <Select
          label="La semana empieza el"
          value={String(weekStart)}
          onChange={onChangeWeekStart}
          options={WEEK_START_OPTIONS}
        />
      ) : null}
      {error ? <Text className="text-expense text-xs">{error}</Text> : null}
    </View>
  );
}

/** Provisión acumulada, global al workspace: apagarla manda sobre el ajuste
 * de cada categoría (ver `CategoryForm`). Lo ya acumulado se conserva, pero
 * no cuenta mientras esté apagada; "Poner en cero" lo borra de verdad. Solo
 * el dueño. */
function RolloverRow({ workspaceId, enabled }: { workspaceId: string; enabled: boolean }) {
  const colors = useColors();
  const setRollover = useSetRolloverSurplus();
  const resetAll = useResetProvisions();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const recalculate = useRecalculateProvisions();
  const [changes, setChanges] = useState<ProvisionChange[] | null>(null);

  async function onPreview() {
    setError(null);
    try {
      setChanges(await recalculate.mutateAsync({ id: workspaceId, apply: false }));
    } catch (err) {
      setError(errorMessage(err, 'No se pudo calcular.'));
    }
  }

  async function onSaveRecalculated() {
    setError(null);
    try {
      await recalculate.mutateAsync({ id: workspaceId, apply: true });
      haptics.success();
      setChanges(null);
      toast('Lo acumulado quedó al día.');
    } catch (err) {
      haptics.error();
      setError(errorMessage(err, 'No se pudo guardar.'));
    }
  }

  async function onToggle(next: boolean) {
    setError(null);
    try {
      await setRollover.mutateAsync({ id: workspaceId, value: next });
      haptics.success();
    } catch (err) {
      haptics.error();
      setError(errorMessage(err, 'No se pudo cambiar.'));
    }
  }

  async function onReset() {
    setError(null);
    try {
      await resetAll.mutateAsync(workspaceId);
      haptics.success();
      setConfirming(false);
      setDone(true);
    } catch (err) {
      haptics.error();
      setError(errorMessage(err, 'No se pudo poner en cero.'));
    }
  }

  return (
    <View className="gap-2 pb-2">
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1">
          <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
            Acumular sobrante
          </Text>
          <Text className="text-text-muted text-xs">
            {enabled
              ? 'Lo que no gastes se suma al período siguiente. Cada categoría se puede excluir desde su ficha.'
              : 'Apagado para todas las categorías: lo que sobra se pierde. Lo ya acumulado se conserva, pero no cuenta.'}
          </Text>
        </View>
        <Switch
          value={enabled}
          disabled={setRollover.isPending}
          onValueChange={(v) => {
            haptics.selection();
            void onToggle(v);
          }}
          accessibilityLabel="Acumular sobrante de presupuesto en todas las categorías"
          trackColor={{ true: colors.primary, false: colors.surface2 }}
          thumbColor="#FFFFFF"
        />
      </View>
      {confirming ? (
        <View className="gap-2 rounded-2xl bg-expense/10 p-3">
          <Text className="text-text text-sm">
            ¿Poner en cero lo acumulado de todas las categorías? No se puede deshacer.
          </Text>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button label="Cancelar" variant="ghost" onPress={() => setConfirming(false)} />
            </View>
            <View className="flex-1">
              <Button label="Poner en cero" loading={resetAll.isPending} onPress={onReset} />
            </View>
          </View>
        </View>
      ) : changes ? (
        <RecalculatePreview
          changes={changes}
          saving={recalculate.isPending}
          onCancel={() => setChanges(null)}
          onSave={onSaveRecalculated}
        />
      ) : (
        <View className="flex-row flex-wrap gap-x-5">
          {enabled ? (
            <Pressable
              onPress={() => {
                haptics.tap();
                setDone(false);
                void onPreview();
              }}
              disabled={recalculate.isPending}
              accessibilityRole="button"
              className="py-1 active:opacity-60"
            >
              <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
                {recalculate.isPending ? 'Calculando…' : 'Volver a calcular lo acumulado'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              haptics.tap();
              setDone(false);
              setConfirming(true);
            }}
            accessibilityRole="button"
            className="py-1 active:opacity-60"
          >
            <Text className="text-expense text-xs" style={{ fontFamily: fonts.semibold }}>
              Poner en cero lo acumulado
            </Text>
          </Pressable>
        </View>
      )}
      {done ? <Text className="text-income text-xs">Listo: lo acumulado quedó en cero.</Text> : null}
      {error ? <Text className="text-expense text-xs">{error}</Text> : null}
    </View>
  );
}

/** Qué cambiaría al volver a calcular lo acumulado, antes de guardarlo. */
function RecalculatePreview({
  changes,
  saving,
  onCancel,
  onSave,
}: {
  changes: ProvisionChange[];
  saving: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (changes.length === 0) {
    return (
      <View className="flex-row items-center justify-between gap-3 rounded-2xl bg-surface-2 p-3">
        <Text className="text-text flex-1 text-sm">Lo acumulado ya coincide con tu historial.</Text>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button" className="active:opacity-60">
          <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
            Listo
          </Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View className="gap-2 rounded-2xl bg-surface-2 p-3">
      <Text className="text-text text-sm">
        Según todos tus presupuestos y gastos, lo acumulado debería ser:
      </Text>
      <ScrollView className="max-h-40" nestedScrollEnabled>
        {changes.map((c) => (
          <View key={c.category} className="flex-row flex-wrap items-baseline justify-between gap-x-3 py-1">
            <Text className="text-text shrink text-sm">{c.category_name}</Text>
            <Text className="text-text-muted text-xs">
              <Money value={c.current} tone="muted" className="text-xs" />
              {' → '}
              <Money value={c.recalculated} className="text-xs" />
            </Text>
          </View>
        ))}
      </ScrollView>
      <Text className="text-text-muted text-xs">
        Si alguna vez lo pusiste en cero a propósito, eso no se tiene en cuenta.
      </Text>
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label="Cancelar" variant="ghost" onPress={onCancel} />
        </View>
        <View className="flex-1">
          <Button label="Usar estos" loading={saving} onPress={onSave} />
        </View>
      </View>
    </View>
  );
}
