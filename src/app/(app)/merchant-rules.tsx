import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  useCategories,
  useDeleteMerchantRule,
  useMerchantRules,
  useSaveMerchantRule,
} from '@/api/queries';
import { errorMessage, fieldErrors } from '@/api/errors';
import type { MerchantRule } from '@/api/types';
import { CategoryPickerField } from '@/components/CategoryGrid';
import { FormScroll } from '@/components/ui/FormScroll';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CategoryAvatar } from '@/components/ui/CategoryAvatar';
import { Icon } from '@/components/ui/Icon';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { usePullRefresh } from '@/components/ui/PullRefresh';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { haptics } from '@/lib/haptics';
import { notifyError } from '@/lib/notifyError';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Qué categoría lleva siempre cada comercio. Gana al historial al sugerir. */
export default function MerchantRulesScreen() {
  const colors = useColors();
  const q = useMerchantRules();
  const categoriesQ = useCategories();
  const remove = useDeleteMerchantRule();
  // La regla abierta en el formulario; 'new' para una nueva.
  const [editing, setEditing] = useState<MerchantRule | 'new' | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const refresh = usePullRefresh(q.isFetching && !q.isLoading, () => q.refetch());
  const rules = q.data ?? [];

  async function onDelete(id: string) {
    try {
      await remove.mutateAsync(id);
      haptics.success();
    } catch (err) {
      notifyError(err, 'No se pudo borrar la regla.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Reglas por comercio" />
      <FormScroll
        contentContainerClassName="gap-3 py-2"
        refreshControl={refresh}
      >
        <Text className="text-text-muted text-sm">
          Elegí a qué categoría va siempre un comercio. Se usa al importar correos, leer recibos y con
          los Atajos. No cambia lo que ya registraste.
        </Text>

        {editing ? (
          <RuleForm
            key={editing === 'new' ? 'new' : editing.id}
            rule={editing === 'new' ? null : editing}
            onClose={() => setEditing(null)}
          />
        ) : (
          <Button
            label="Nueva regla"
            variant="ghost"
            onPress={() => {
              haptics.tap();
              setEditing('new');
            }}
          />
        )}

        {q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : rules.length === 0 ? (
          editing ? null : (
            <EmptyState title="Sin reglas" hint="Por ejemplo: Uber siempre va a Transporte." />
          )
        ) : (
          <Card>
            {rules.map((rule, i) => {
              const category = categoriesQ.data?.find((c) => c.id === rule.category);
              return (
                <View key={rule.id} className={`flex-row items-center gap-3 py-3 ${i > 0 ? 'border-t border-border/30' : ''}`}>
                  {deletingId === rule.id ? (
                    <>
                      <Text className="text-text min-w-0 flex-1 text-sm">¿Borrar la regla de «{rule.merchant}»?</Text>
                      <Pressable onPress={() => setDeletingId(null)} accessibilityRole="button" hitSlop={8}>
                        <Text className="text-text-muted text-sm">Cancelar</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => onDelete(rule.id)}
                        disabled={remove.isPending}
                        accessibilityRole="button"
                        hitSlop={8}
                      >
                        <Text className="text-expense text-sm" style={{ fontFamily: fonts.semibold }}>
                          Borrar
                        </Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable
                        onPress={() => {
                          haptics.tap();
                          setEditing(rule);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Editar regla: ${rule.merchant} va a ${rule.category_name}`}
                        className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-60"
                      >
                        <CategoryAvatar icon={category?.icon} color={category?.color} size={36} />
                        <View className="min-w-0 flex-1">
                          <Text className="text-text text-base" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
                            {rule.merchant}
                          </Text>
                          <Text className="text-text-muted text-xs" numberOfLines={1}>
                            {rule.category_name}
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          haptics.tap();
                          setDeletingId(rule.id);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Borrar regla de ${rule.merchant}`}
                        hitSlop={8}
                      >
                        <Icon name="trash" size={16} color={colors.textMuted} />
                      </Pressable>
                    </>
                  )}
                </View>
              );
            })}
          </Card>
        )}
      </FormScroll>
    </Screen>
  );
}

function RuleForm({ rule, onClose }: { rule: MerchantRule | null; onClose: () => void }) {
  const categoriesQ = useCategories();
  const save = useSaveMerchantRule();
  const [merchant, setMerchant] = useState(rule?.merchant ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(rule?.category ?? null);
  const [type, setType] = useState(
    categoriesQ.data?.find((c) => c.id === rule?.category)?.type ?? 'expense',
  );
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fields = error ? fieldErrors(error) : {};

  async function onSave() {
    if (!categoryId) return;
    setError(null);
    try {
      await save.mutateAsync({ id: rule?.id, input: { merchant: merchant.trim(), category: categoryId } });
      haptics.success();
      onClose();
    } catch (err) {
      haptics.error();
      setError(err);
    }
  }

  return (
    <Card title={rule ? 'Editar regla' : 'Nueva regla'}>
      <View className="gap-3">
        <TextField
          label="Si el comercio dice"
          value={merchant}
          onChangeText={setMerchant}
          placeholder="Uber"
          maxLength={100}
          error={fields.merchant}
        />
        <Segmented
          value={type}
          onChange={(v) => {
            setType(v);
            setCategoryId(null);
          }}
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Ingreso' },
          ]}
        />
        <CategoryPickerField
          label="Va a"
          categories={categoriesQ.data ?? []}
          type={type}
          value={categoryId}
          open={picking}
          onToggle={() => setPicking((v) => !v)}
          onChange={(v) => {
            setCategoryId(v || null);
            setPicking(false);
          }}
          loading={categoriesQ.isLoading}
          error={fields.category}
        />
        {error && !fields.merchant && !fields.category ? (
          <Text className="text-expense text-sm">{errorMessage(error, 'No se pudo guardar la regla.')}</Text>
        ) : null}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button label="Cancelar" variant="ghost" onPress={onClose} />
          </View>
          <View className="flex-1">
            <Button
              label="Guardar"
              disabled={merchant.trim().length < 2 || !categoryId}
              loading={save.isPending}
              onPress={onSave}
            />
          </View>
        </View>
      </View>
    </Card>
  );
}
