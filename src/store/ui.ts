/**
 * Preferencias de interfaz que sobreviven al recargar: la última subpestaña
 * elegida en "Inicio" (Resumen / Lista / Calendario), etc.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { asyncKVStorage } from './kvStorage';

export type OverviewTab = 'resumen' | 'lista' | 'calendario';

interface UIState {
  overviewTab: OverviewTab;
  setOverviewTab: (tab: OverviewTab) => void;
  /** Si ya se mostró la aclaración "buscando en todos tus movimientos" -- se
   * muestra sólo la primera vez que alguien busca, no en cada búsqueda. */
  hasSeenSearchAllHint: boolean;
  dismissSearchAllHint: () => void;
  /** Oculta las cifras grandes de los headers de Inicio y Presupuesto (el "ojito"). */
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
  /** Orden y secciones ocultas de Inicio, en este dispositivo (ver `homeSections`). */
  homeOrder: string[];
  homeHidden: string[];
  setHomeOrder: (order: string[]) => void;
  toggleHomeSection: (section: string) => void;
  /** El último ingreso que ya se repartió, o se descartó repartir. */
  splitHandled: string | null;
  setSplitHandled: (transactionId: string) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      overviewTab: 'resumen',
      setOverviewTab: (overviewTab) => set({ overviewTab }),
      hasSeenSearchAllHint: false,
      dismissSearchAllHint: () => set({ hasSeenSearchAllHint: true }),
      hideAmounts: false,
      toggleHideAmounts: () => set((s) => ({ hideAmounts: !s.hideAmounts })),
      homeOrder: [],
      homeHidden: [],
      setHomeOrder: (homeOrder) => set({ homeOrder }),
      toggleHomeSection: (section) =>
        set((s) => ({
          homeHidden: s.homeHidden.includes(section)
            ? s.homeHidden.filter((h) => h !== section)
            : [...s.homeHidden, section],
        })),
      splitHandled: null,
      setSplitHandled: (splitHandled) => set({ splitHandled }),
    }),
    {
      name: 'budget.ui',
      storage: createJSONStorage(() => asyncKVStorage),
    },
  ),
);
