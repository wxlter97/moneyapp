import { resumenWidget } from './ResumenWidget';

/** Al cerrar sesión, que no queden montos de la cuenta en la pantalla de inicio. */
export function clearWidgets() {
  resumenWidget.updateSnapshot({ message: 'Iniciá sesión para ver tu resumen.' });
}
