import { create } from 'zustand';

/**
 * Si la última petición llegó al servidor. Lo mantiene `api/client.ts` con cada
 * respuesta, así también se entera cuando hay Wi-Fi pero el servidor no contesta.
 */
export const useConnectionStore = create<{ online: boolean }>()(() => ({ online: true }));

export function setOnline(online: boolean) {
  if (useConnectionStore.getState().online !== online) useConnectionStore.setState({ online });
}
