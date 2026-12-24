import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { askNotificationPermission } from '@/lib/notifications';
import { flushShortcutPayments, shortcutWallets } from '@/lib/paymentShortcut';
import { useAuthStore } from '@/store/auth';
import { useConnectionStore } from '@/store/connection';
import { sendOutbox } from '@/store/outbox';
import { toast } from '@/store/snackbar';

/** Envía lo que quedó sin conexión: al abrir, al volver a la app y al volver la señal. */
export function OutboxSync() {
  const userId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (userId == null) return;
    async function sync() {
      const [notes, payments] = await Promise.all([
        sendOutbox(userId!).catch(() => 0),
        flushShortcutPayments(),
      ]);
      if (notes + payments === 0) return;
      void queryClient.invalidateQueries({ queryKey: ['ws'], type: 'all' });
      // Los pagos del atajo avisan solos, cada uno con su categoría.
      if (notes > 0) toast(notes === 1 ? 'Se envió 1 movimiento pendiente.' : `Se enviaron ${notes} movimientos pendientes.`);
    }
    void sync();
    // Quien activó el atajo antes de que avisara; el iPhone lo pregunta una sola vez.
    if (shortcutWallets().length > 0) void askNotificationPermission();
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') void sync();
    });
    const stop = useConnectionStore.subscribe((s, prev) => {
      if (s.online && !prev.online) void sync();
    });
    return () => {
      app.remove();
      stop();
    };
  }, [userId, queryClient]);

  return null;
}
