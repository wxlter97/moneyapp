import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { haptics } from '@/lib/haptics';
import {
  cycleFlag,
  EMPTY_FILTERS,
  FLAGS,
  REFUND_OPTIONS,
  toggle,
  type ActiveFilter,
  type TransactionFilters,
} from '@/lib/transactionFilters';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

export type FilterScope = 'month' | 'all';
type Named = { id: string; name: string };

interface Props {
  value: TransactionFilters;
  onChange: (next: TransactionFilters) => void;
  scope: FilterScope;
  onScope: (scope: FilterScope) => void;
  /** Con texto en el buscador siempre se busca en todo: no hay qué elegir. */
  scopeLocked: boolean;
  wallets: Named[];
  categories: Named[];
  tags: Named[];
  activeCount: number;
}

export function TransactionFilterPanel({
  value,
  onChange,
  scope,
  onScope,
  scopeLocked,
  wallets,
  categories,
  tags,
  activeCount,
}: Props) {
  const lists = [
    { key: 'wallets', title: 'Carteras', group: 'Cartera', options: wallets },
    { key: 'categories', title: 'Categorías', group: 'Categoría', options: categories },
    { key: 'tags', title: 'Etiquetas', group: 'Etiqueta', options: tags },
  ] as const;

  return (
    <View className="gap-4 rounded-2xl border border-border/60 bg-surface p-3">
      {scopeLocked ? null : (
        <Section title="Buscar en">
          <Segmented
            value={scope}
            onChange={onScope}
            options={[
              { value: 'month', label: 'Este mes' },
              { value: 'all', label: 'Todo el historial' },
            ]}
          />
        </Section>
      )}

      <Section title="Tipo">
        <Segmented
          value={value.type ?? 'all'}
          onChange={(t) => onChange({ ...value, type: t === 'all' ? null : t })}
          options={[
            { value: 'all', label: 'Todas' },
            { value: 'income', label: 'Ingresos' },
            { value: 'expense', label: 'Gastos' },
            { value: 'transfer', label: 'Transfer.' },
          ]}
        />
      </Section>

      <TextField
        label="Monto"
        placeholder="Todo o una parte, p. ej. 45.9"
        value={value.amountText}
        onChangeText={(amountText) => onChange({ ...value, amountText })}
        inputMode="decimal"
        autoCorrect={false}
      />

      <Section title="Reembolsos">
        <View className="flex-row flex-wrap gap-2">
          {REFUND_OPTIONS.map((o) => (
            <FilterChip
              key={o.value}
              group="Reembolsos"
              label={o.label}
              active={value.refund === o.value}
              onPress={() => onChange({ ...value, refund: value.refund === o.value ? null : o.value })}
            />
          ))}
        </View>
      </Section>

      {lists.map(({ key, title, group, options }) =>
        options.length > 0 ? (
          <Section key={key} title={title}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="gap-2"
            >
              {options.map((o) => (
                <FilterChip
                  key={o.id}
                  group={group}
                  label={o.name}
                  active={value[key].includes(o.id)}
                  onPress={() => onChange({ ...value, [key]: toggle(value[key], o.id) })}
                />
              ))}
            </ScrollView>
          </Section>
        ) : null,
      )}

      <Section title="Características">
        <View className="flex-row flex-wrap gap-2">
          {FLAGS.map(({ key, yes, no }) => (
            <FilterChip
              key={key}
              group="Características"
              label={value.flags[key] === false ? no : yes}
              active={value.flags[key] !== undefined}
              onPress={() => onChange({ ...value, flags: cycleFlag(value.flags, key) })}
            />
          ))}
        </View>
        <Text className="text-text-muted text-xs">Tocá otra vez para ver las que no la tienen.</Text>
      </Section>

      {activeCount > 0 ? (
        <Pressable
          onPress={() => {
            haptics.tap();
            onChange(EMPTY_FILTERS);
          }}
          accessibilityRole="button"
          className="items-center py-1 active:opacity-60"
        >
          <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
            Limpiar filtros
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Con el panel cerrado: qué filtros están puestos, cada uno se quita al tocarlo. */
export function ActiveFilterChips({
  filters,
  onChange,
}: {
  filters: ActiveFilter[];
  onChange: (next: TransactionFilters) => void;
}) {
  const colors = useColors();
  return (
    <View className="flex-row flex-wrap gap-2">
      {filters.map((f) => (
        <Pressable
          key={f.key}
          onPress={() => {
            haptics.selection();
            onChange(f.without);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Quitar filtro: ${f.label}`}
          className="flex-row items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1.5 active:opacity-70"
        >
          <Text className="text-text text-xs">{f.label}</Text>
          <Icon name="close" size={10} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text className="text-text-muted text-xs uppercase tracking-wide">{title}</Text>
      {children}
    </View>
  );
}

function FilterChip({
  group,
  label,
  active,
  onPress,
}: {
  /** Distingue el `accessibilityLabel` cuando dos grupos comparten un nombre. */
  group: string;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${group}: ${label}`}
      accessibilityState={{ selected: active }}
      className={`rounded-full border px-3 py-1.5 active:opacity-70 ${
        active ? 'border-primary bg-primary' : 'border-border bg-surface-2'
      }`}
    >
      <Text className={active ? 'text-primary-fg text-xs font-semibold' : 'text-text-muted text-xs'} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
