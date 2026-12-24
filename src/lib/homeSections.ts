/** Las secciones de Inicio que se pueden ordenar y ocultar. */
export const HOME_SECTIONS = {
  forecast: 'Cómo cerrás el mes',
  daily: 'Saldo día a día',
  categories: 'En qué gastás',
  streak: 'Racha y logros',
  nudges: 'Sugerencias',
  scheduled: 'Programado',
  glance: 'De un vistazo',
} as const;

export type HomeSection = keyof typeof HOME_SECTIONS;

const DEFAULT_ORDER = Object.keys(HOME_SECTIONS) as HomeSection[];

/** El orden guardado, sin secciones que ya no existen y con las nuevas en el lugar que les
 * toca: detrás de la que las precede en el orden original. */
export function orderSections(saved: string[]): HomeSection[] {
  const order = saved.filter((s, i): s is HomeSection => s in HOME_SECTIONS && saved.indexOf(s) === i);
  DEFAULT_ORDER.forEach((section, i) => {
    if (order.includes(section)) return;
    const before = DEFAULT_ORDER.slice(0, i).reverse().find((s) => order.includes(s));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, section);
  });
  return order;
}
