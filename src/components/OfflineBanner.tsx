import { useState } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import { useAuthStore } from '@/store/auth';
import { useConnectionStore } from '@/store/connection';
import { useOutboxStore } from '@/store/outbox';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Avisa que lo que se ve es la última copia guardada (un toque vuelve a probar) y
 * cuántos movimientos esperan para enviarse. */
export function OfflineBanner() {
  const online = useConnectionStore((s) => s.online);
  const queryClient = useQueryClient();
  const colors = useColors();
  const [retrying, setRetrying] = useState(false);
  const userId = useAuthStore((s) => s.user?.id);
  const waiting = useOutboxStore((s) => s.items.filter((i) => i.userId === userId).length);

  const waitingRow =
    waiting > 0 ? (
      <Pressable
        onPress={() => router.push('/pending')}
        accessibilityRole="button"
        className="mb-1 flex-row items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 active:opacity-70"
      >
        <Text className="text-text flex-1 text-xs">
          {waiting === 1 ? '1 movimiento sin enviar.' : `${waiting} movimientos sin enviar.`}
        </Text>
        <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
          Ver
        </Text>
      </Pressable>
    ) : null;
  if (online) return waitingRow;

  async function retry() {
    setRetrying(true);
    try {
      await queryClient.refetchQueries({ type: 'active' });
    } finally {
      setRetrying(false);
    }
  }

  return (
    <>
    {waitingRow}
    <Pressable
      onPress={retry}
      disabled={retrying}
      accessibilityRole="button"
      className="mb-1 flex-row items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 active:opacity-70"
    >
      <Text className="text-text flex-1 text-xs">Sin conexión. Ves lo último que se guardó.</Text>
      {retrying ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Text className="text-primary text-xs" style={{ fontFamily: fonts.semibold }}>
          Reintentar
        </Text>
      )}
    </Pressable>
    </>
  );
}
