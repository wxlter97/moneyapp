import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import axios from 'axios';
import * as Network from 'expo-network';
import { AppState, Platform } from 'react-native';

import { QUERY_PERSIST_MAX_AGE } from './queryPersister';

// En web, React Query ya se entera solo de que la ventana volvió al frente y de
// que volvió la conexión; en nativo hay que decírselo.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (next) => focusManager.setFocused(next === 'active'));
  onlineManager.setEventListener((setOnline) => {
    const sub = Network.addNetworkStateListener((s) => setOnline(s.isConnected !== false));
    return () => sub.remove();
  });
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // La caché persistida (ver `queryPersister.ts`) restaura queries
      // "inactivas" al arrancar la app -- si `gcTime` fuera el default (5 min),
      // React Query las tira antes de que el usuario llegue a verlas.
      gcTime: QUERY_PERSIST_MAX_AGE,
      // Sin internet se intenta igual y falla rápido: en pausa (el default) una
      // pantalla sin copia guardada se quedaba vacía, sin decir por qué.
      networkMode: 'always',
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        // No reintentar errores de cliente (4xx): 401 lo maneja el interceptor.
        if (axios.isAxiosError(error) && error.response) {
          const s = error.response.status;
          if (s >= 400 && s < 500) return false;
        }
        return failureCount < 2;
      },
      // Al volver a la app se pide de nuevo lo que tenga más de `staleTime`: en el
      // teléfono puede quedar abierta días.
      refetchOnWindowFocus: true,
    },
    mutations: {
      // Ídem: en pausa, «Guardar» se quedaba girando hasta que volviera la señal.
      networkMode: 'always',
      retry: false,
    },
  },
});
