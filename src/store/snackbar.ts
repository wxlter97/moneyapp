import { create } from 'zustand';

interface ShowOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Se dispara solo si se deja vencer el tiempo o si otro aviso lo reemplaza (no si se llama a `hide()` a mano). */
  onTimeout?: () => void;
  /** ms visible antes de auto-ocultarse. */
  duration?: number;
}

interface SnackbarState {
  visible: boolean;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  show: (opts: ShowOptions) => void;
  /** Oculta ya (p. ej. al tocar la acción) y cancela el `onTimeout` pendiente. */
  hide: () => void;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let pendingTimeout: (() => void) | undefined;

function clearTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  pendingTimeout = undefined;
}

/**
 * Snackbar global de una sola línea (p. ej. "Eliminado · Deshacer"). Un solo
 * mensaje a la vez: mostrar uno nuevo reemplaza al anterior y dispara su
 * `onTimeout` en el acto, porque ya no hay forma de deshacerlo (si no, un
 * borrado se perdía cuando aparecía otro aviso encima).
 */
export const useSnackbarStore = create<SnackbarState>((set) => ({
  visible: false,
  message: '',
  actionLabel: undefined,
  onAction: undefined,

  show: ({ message, actionLabel, onAction, onTimeout, duration = 4000 }) => {
    const replaced = pendingTimeout;
    clearTimer();
    replaced?.();
    set({ visible: true, message, actionLabel, onAction });
    pendingTimeout = onTimeout;
    timer = setTimeout(() => {
      clearTimer();
      set({ visible: false });
      onTimeout?.();
    }, duration);
  },

  hide: () => {
    clearTimer();
    set({ visible: false });
  },
}));

/** Confirmación corta de que algo se guardó, sin acción. */
export function toast(message: string) {
  useSnackbarStore.getState().show({ message, duration: 2500 });
}
