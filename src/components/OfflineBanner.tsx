import { useState } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useConnectionStore } from '@/store/connection';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Avisa que lo que se ve es la última copia guardada; un toque vuelve a probar. */
export function OfflineBanner() {
  const online = useConnectionStore((s) => s.online);
  const queryClient = useQueryClient();
  const colors = useColors();
  const [retrying, setRetrying] = useState(false);
  if (online) return null;

  async function retry() {
    setRetrying(true);
    try {
      await queryClient.refetchQueries({ type: 'active' });
    } finally {
      setRetrying(false);
    }
  }

  return (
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
  );
}
