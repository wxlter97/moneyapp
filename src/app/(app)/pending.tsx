import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useCategories, useWallets } from '@/api/queries';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/states';
import { formatShortDate } from '@/lib/date';
import { useAuthStore } from '@/store/auth';
import { sendOutbox, useOutboxStore, type OutboxItem } from '@/store/outbox';
import { toast } from '@/store/snackbar';
import { fonts } from '@/theme/typography';

/** Lo anotado sin conexión que todavía no llegó al servidor. */
export default function PendingScreen() {
  const userId = useAuthStore((s) => s.user?.id);
  const all = useOutboxStore((s) => s.items);
  const items = all.filter((i) => i.userId === userId);
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(false);

  async function onSend() {
    if (userId == null) return;
    setSending(true);
    try {
      const sent = await sendOutbox(userId, true);
      if (sent > 0) void queryClient.invalidateQueries({ queryKey: ['ws'], type: 'all' });
      const left = useOutboxStore.getState().items.filter((i) => i.userId === userId);
      if (left.length === 0) toast('Todo enviado.');
      else if (left.some((i) => !i.error)) toast('Todavía no hay conexión con el servidor.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Sin enviar" />
      <ScrollView contentContainerClassName="gap-3 py-2">
        {items.length === 0 ? (
          <EmptyState title="Nada pendiente" hint="Todo lo que anotaste ya está guardado." />
        ) : (
          <>
            <Text className="text-text-muted text-sm leading-5">
              Se envían solos cuando vuelve la conexión. En este dispositivo ya cuentan en tus saldos y
              en tu presupuesto, salvo los que tienen un error.
            </Text>
            {items.map((item) => (
              <PendingCard key={item.id} item={item} />
            ))}
            <Button label="Enviar ahora" loading={sending} onPress={onSend} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function PendingCard({ item }: { item: OutboxItem }) {
  const remove = useOutboxStore((s) => s.remove);
  const { data: wallets } = useWallets();
  const { data: categories } = useCategories();
  const [confirming, setConfirming] = useState(false);
  const { input } = item;
  const wallet = wallets?.find((w) => w.id === input.wallet);
  const category = categories?.find((c) => c.id === input.category);
  const title =
    input.description || category?.name || (input.type === 'transfer' ? 'Transferencia' : 'Movimiento');

  return (
    <Card>
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-0.5">
          <Text className="text-text text-base" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
            {title}
          </Text>
          <Text className="text-text-muted text-xs" numberOfLines={1}>
            {[formatShortDate(input.date), category?.name, wallet?.name].filter(Boolean).join(' · ')}
          </Text>
          {item.error ? <Text className="text-expense mt-1 text-xs">{item.error}</Text> : null}
        </View>
        <Money value={input.amount} currency={wallet?.currency ?? 'USD'} className="text-sm font-semibold" />
      </View>
      {confirming ? (
        <View className="mt-3 gap-2 rounded-2xl bg-expense/10 p-3">
          <Text className="text-text text-sm">¿Descartarlo? Todavía no se guardó en ningún otro lado.</Text>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button label="Cancelar" variant="ghost" onPress={() => setConfirming(false)} />
            </View>
            <View className="flex-1">
              <Button label="Descartar" onPress={() => remove(item.id)} />
            </View>
          </View>
        </View>
      ) : (
        <View className="mt-3">
          <Button label="Descartar" variant="ghost" onPress={() => setConfirming(true)} />
        </View>
      )}
    </Card>
  );
}
