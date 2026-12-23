import { useMemo, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useLoyaltyCategoryTypes,
  useResetCategoryProvision,
  useUpdateCategory,
} from '@/api/queries';
import { errorMessage, fieldErrors } from '@/api/errors';
import type { CategoryInput, CategoryType } from '@/api/types';
import { FormScroll } from '@/components/ui/FormScroll';
import { dismissModal } from '@/components/ui/ModalHeader';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { Select } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { LoadingState } from '@/components/ui/states';
import { haptics } from '@/lib/haptics';
import { toast } from '@/store/snackbar';
import { useColors } from '@/theme';
import { muteColor } from '@/theme/accents';
import { fonts } from '@/theme/typography';

interface CategoryFormProps {
  categoryId?: string;
  /** Tipo inicial al crear (p. ej. desde el form de gasto). */
  initialType?: CategoryType;
  /** Grupo (categoría padre) preseleccionado al crear una subcategoría. */
  initialParent?: string;
}

const TYPE_OPTIONS: { value: CategoryType; label: string }[] = [
  { value: 'expense', label: 'Gasto' },
  { value: 'income', label: 'Ingreso' },
];

const SWATCHES = [
  '#F97316', '#22C55E', '#3B82F6', '#8B5CF6', '#EAB308', '#EF4444',
  '#EC4899', '#14B8A6', '#6366F1', '#A855F7', '#06B6D4', '#84CC16',
  '#F43F5E', '#64748B', '#94A3B8',
];

export function CategoryForm({
  categoryId,
  initialType = 'expense',
  initialParent,
}: CategoryFormProps) {
  const colors = useColors();
  const editing = !!categoryId;
  const categoriesQ = useCategories();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const remove = useDeleteCategory();
  const resetProvision = useResetCategoryProvision();
  const [provisionReset, setProvisionReset] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const existing = useMemo(
    () => categoriesQ.data?.find((c) => c.id === categoryId),
    [categoriesQ.data, categoryId],
  );

  const initialParentCat = useMemo(
    () => categoriesQ.data?.find((c) => c.id === initialParent),
    [categoriesQ.data, initialParent],
  );

  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>(
    initialParentCat?.type ?? initialType,
  );
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [parentId, setParentId] = useState<string | null>(initialParent ?? null);
  const [categoryTypeId, setCategoryTypeId] = useState<string | null>(null);
  const [rolloverSurplus, setRolloverSurplus] = useState(true);
  const [isSavings, setIsSavings] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [prefilled, setPrefilled] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Al crear una subcategoría, hereda el tipo del grupo cuando cargan los datos.
  // Se ajusta durante el render, sólo cuando el grupo cambia (no en cada render).
  const [seenParentId, setSeenParentId] = useState<string | null>(null);
  if (!editing && initialParentCat && initialParentCat.id !== seenParentId) {
    setSeenParentId(initialParentCat.id);
    setType(initialParentCat.type);
    setParentId(initialParentCat.id);
  }

  if (editing && !prefilled && existing) {
    setName(existing.name);
    setType(existing.type);
    setIcon(existing.icon ?? '');
    setColor(existing.color || null);
    setParentId(existing.parent);
    setCategoryTypeId(existing.category_type);
    setRolloverSurplus(existing.rollover_surplus ?? true);
    setIsSavings(existing.is_savings ?? false);
    setPrefilled(true);
  }

  // Rubro estándar del catálogo de lealtad (opcional): mapea esta categoría a
  // uno para heredar las tasas de puntos/cashback/descuento que le
  // correspondan en las tarjetas con producto asignado (ver `WalletForm`).
  const categoryTypesQ = useLoyaltyCategoryTypes();
  const categoryTypeOptions = useMemo(
    () =>
      (categoryTypesQ.data ?? []).map((t) => ({
        value: t.id,
        label: t.icon ? `${t.icon} ${t.name}` : t.name,
      })),
    [categoryTypesQ.data],
  );

  const parentOptions = useMemo(
    () =>
      (categoriesQ.data ?? [])
        .filter((c) => c.type === type && c.id !== categoryId && c.parent === null)
        .map((c) => ({ value: c.id, label: `${c.icon ? `${c.icon} ` : ''}${c.name}` })),
    [categoriesQ.data, type, categoryId],
  );

  // Dentro de un grupo de ahorro todo es ahorro (igual que en el servidor).
  const parentIsSavings = !!categoriesQ.data?.find((c) => c.id === parentId)?.is_savings;
  const savings = type === 'expense' && (parentIsSavings || isSavings);

  const busy = create.isPending || update.isPending || remove.isPending;
  const canSubmit = name.trim().length > 0 && !busy;

  async function onSubmit() {
    setFormError(null);
    setFields({});
    const payload: CategoryInput = {
      name: name.trim(),
      type,
      icon: icon.trim(),
      color: color ?? '',
      parent: parentId || null,
      category_type: categoryTypeId || null,
      rollover_surplus: rolloverSurplus,
      is_savings: savings,
    };
    try {
      if (editing) await update.mutateAsync({ id: categoryId!, input: payload });
      else await create.mutateAsync(payload);
      toast(editing ? 'Cambios guardados.' : 'Categoría creada.');
      dismissModal();
    } catch (err) {
      setFields(fieldErrors(err));
      setFormError(errorMessage(err, 'No se pudo guardar la categoría.'));
    }
  }

  async function onDelete() {
    if (!categoryId) return;
    try {
      await remove.mutateAsync(categoryId);
      toast('Categoría eliminada.');
      dismissModal();
    } catch (err) {
      setConfirmingDelete(false);
      setFormError(
        errorMessage(err, 'No se pudo eliminar (¿tiene transacciones o subcategorías?).'),
      );
    }
  }

  if (editing && categoriesQ.isLoading) return <LoadingState />;

  return (
    <View className="flex-1">
      <FormScroll contentContainerClassName="gap-4 py-3">
        {!editing ? (
          <View className="gap-1.5">
            <Text className="text-text-muted text-sm">Tipo</Text>
            <Segmented
              value={type}
              onChange={(v) => {
                setType(v);
                setParentId(null);
              }}
              options={TYPE_OPTIONS}
            />
          </View>
        ) : null}

        <TextField
          label="Nombre"
          value={name}
          onChangeText={setName}
          placeholder="Comida, Sueldo, Transporte…"
          error={fields.name}
        />

        <TextField
          label="Icono (emoji, opcional)"
          value={icon}
          onChangeText={(t) => setIcon(t.slice(0, 4))}
          placeholder="🍽"
          error={fields.icon}
        />

        <View className="gap-1.5">
          <Text className="text-text-muted text-sm">Color (opcional)</Text>
          <View className="flex-row flex-wrap gap-2">
            <Pressable
              onPress={() => {
                haptics.selection();
                setColor(null);
              }}
              className={`h-8 w-8 items-center justify-center rounded-full border ${
                color === null ? 'border-primary' : 'border-border'
              }`}
              accessibilityRole="button"
            >
              <Text className="text-text-muted text-xs">—</Text>
            </Pressable>
            {SWATCHES.map((c) => (
              <Pressable
                key={c}
                onPress={() => {
                  haptics.selection();
                  setColor(c);
                }}
                style={{ backgroundColor: muteColor(c) ?? c }}
                className={`h-8 w-8 rounded-full border-2 ${
                  color === c ? 'border-text' : 'border-transparent'
                }`}
                accessibilityRole="button"
              />
            ))}
          </View>
        </View>

        {parentOptions.length > 0 ? (
          <Select
            label="Categoría padre (opcional)"
            value={parentId}
            onChange={setParentId}
            options={[{ value: '', label: 'Ninguna' }, ...parentOptions]}
            placeholder="Ninguna"
          />
        ) : null}

        <Select
          label="Rubro para tarjetas con recompensas (opcional)"
          value={categoryTypeId}
          onChange={setCategoryTypeId}
          options={[{ value: '', label: 'Sin especificar' }, ...categoryTypeOptions]}
          placeholder="Sin especificar"
        />

        {type === 'expense' ? (
          <View className="flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                Es ahorro
              </Text>
              <Text className="text-text-muted text-xs">
                {parentIsSavings
                  ? 'Su categoría padre es de ahorro.'
                  : savings
                    ? 'No cuenta como gasto, y su presupuesto es una meta: superarla es bueno.'
                    : 'Activalo si acá apartás dinero en vez de gastarlo.'}
              </Text>
            </View>
            <Switch
              value={savings}
              disabled={parentIsSavings}
              onValueChange={(v) => {
                haptics.selection();
                setIsSavings(v);
              }}
              accessibilityLabel="Es ahorro"
              trackColor={{ true: colors.primary, false: colors.surface2 }}
              thumbColor="#FFFFFF"
            />
          </View>
        ) : null}

        {type === 'expense' && !savings ? (
          <View className="flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                Acumular sobrante
              </Text>
              <Text className="text-text-muted text-xs">
                {rolloverSurplus
                  ? 'Lo que no gastes del presupuesto se suma al período siguiente.'
                  : 'Lo que no gastes se pierde al cerrar el período. Lo ya acumulado se conserva, pero no cuenta mientras esté apagado.'}
              </Text>
            </View>
            <Switch
              value={rolloverSurplus}
              onValueChange={(v) => {
                haptics.selection();
                setRolloverSurplus(v);
              }}
              accessibilityLabel="Acumular sobrante de presupuesto"
              trackColor={{ true: colors.primary, false: colors.surface2 }}
              thumbColor="#FFFFFF"
            />
          </View>
        ) : null}

        {editing && type === 'expense' && !savings ? (
          <View className="items-start gap-1">
            <Pressable
              onPress={async () => {
                haptics.tap();
                setFormError(null);
                // Irreversible: se pide un segundo toque en vez de borrar de una.
                if (!confirmingReset) {
                  setProvisionReset(false);
                  setConfirmingReset(true);
                  return;
                }
                try {
                  await resetProvision.mutateAsync(categoryId!);
                  haptics.success();
                  setConfirmingReset(false);
                  setProvisionReset(true);
                } catch (err) {
                  haptics.error();
                  setFormError(errorMessage(err, 'No se pudo poner en cero.'));
                }
              }}
              disabled={resetProvision.isPending || busy}
              accessibilityRole="button"
              className="py-1 active:opacity-60"
            >
              <Text className="text-expense text-sm" style={{ fontFamily: fonts.semibold }}>
                {confirmingReset
                  ? 'Tocá de nuevo para confirmar (no se puede deshacer)'
                  : 'Poner en cero lo acumulado de esta categoría'}
              </Text>
            </Pressable>
            {provisionReset ? (
              <Text className="text-income text-xs">Listo: lo acumulado quedó en cero.</Text>
            ) : null}
          </View>
        ) : null}

        {formError ? <Text className="text-expense text-sm">{formError}</Text> : null}

        <Button
          label={editing ? 'Guardar cambios' : 'Crear categoría'}
          loading={create.isPending || update.isPending}
          disabled={!canSubmit}
          onPress={onSubmit}
        />

        {editing && !confirmingDelete ? (
          <Pressable
            onPress={() => {
              haptics.tap();
              setConfirmingDelete(true);
            }}
            disabled={busy}
            className="items-center py-2 active:opacity-60"
            accessibilityRole="button"
          >
            <Text className="text-expense text-sm" style={{ fontFamily: fonts.semibold }}>
              Eliminar categoría
            </Text>
          </Pressable>
        ) : null}

        {editing && confirmingDelete ? (
          <View className="gap-2 rounded-2xl bg-expense/10 p-3">
            <Text className="text-text text-sm">¿Eliminar esta categoría?</Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Cancelar"
                  variant="ghost"
                  onPress={() => setConfirmingDelete(false)}
                />
              </View>
              <View className="flex-1">
                <Button label="Eliminar" loading={remove.isPending} onPress={onDelete} />
              </View>
            </View>
          </View>
        ) : null}
      </FormScroll>
    </View>
  );
}
