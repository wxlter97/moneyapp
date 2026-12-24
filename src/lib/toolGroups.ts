import { Linking } from 'react-native';
import { router } from 'expo-router';

import type { IconName } from '@/components/ui/Icon';
import { MONEY_CALC_URL } from '@/lib/moneyCalc';
import { normalizeText } from '@/lib/loyaltyRate';
import type { FeatureKey } from '@/lib/planFeatures';

export interface Tool {
  icon: IconName;
  label: string;
  hint: string;
  onPress: () => void;
  /** Acción destructiva: es el único ícono que se pinta con color (rojo). */
  destructive?: boolean;
  /** Si el plan efectivo no tiene esta feature, el tile se oculta directo
   * (no se muestra para después fallar) -- ver `/tools/[group].tsx`, que la
   * filtra con el plan ya en caché (`useMyPlan`), sin pedirlo de nuevo. */
  feature?: FeatureKey;
}

export interface ToolGroup {
  id: string;
  icon: IconName;
  label: string;
  hint: string;
  tools: Tool[];
}

/**
 * Herramientas agrupadas en carpetas (Herramientas → una carpeta → sus
 * opciones), en vez de 18+ botones sueltos en una sola pantalla: cuesta
 * encontrar algo así. Cada carpeta es su propia ruta (`/tools/[group]`), que
 * reusa el mismo grid de tiles que antes tenía la pantalla principal.
 */
export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'account',
    icon: 'users',
    label: 'Cuenta',
    hint: 'Perfil, seguridad, gente, presupuestos',
    tools: [
      {
        icon: 'users',
        label: 'Perfil',
        hint: 'Tu cuenta y vincular Google',
        onPress: () => router.push('/account'),
      },
      {
        icon: 'card',
        label: 'Presupuestos',
        hint: 'Ver, crear, renombrar o borrar los tuyos',
        onPress: () => router.push('/workspaces'),
      },
      {
        icon: 'lock',
        label: 'Seguridad',
        hint: 'Bloqueo con Face ID o PIN',
        onPress: () => router.push('/security'),
      },
      {
        icon: 'bell',
        label: 'Notificaciones',
        hint: 'Recordatorios de recurrentes, cuotas y presupuesto',
        onPress: () => router.push('/notifications'),
        feature: 'notifications',
      },
      {
        icon: 'users',
        label: 'Miembros',
        hint: 'Quién ve y edita este presupuesto',
        onPress: () => router.push('/members'),
      },
      {
        icon: 'mail',
        label: 'Invitaciones',
        hint: 'Presupuestos a los que te invitaron',
        onPress: () => router.push('/invitations'),
      },
    ],
  },
  {
    id: 'organization',
    icon: 'tag',
    label: 'Organización',
    hint: 'Categorías, etiquetas, cuotas',
    tools: [
      {
        icon: 'tag',
        label: 'Categorías',
        hint: 'Grupos y subcategorías',
        onPress: () => router.push('/categories'),
      },
      {
        icon: 'hash',
        label: 'Etiquetas',
        hint: 'Agrupa gasto transversal a la categoría',
        onPress: () => router.push('/tags'),
      },
      {
        icon: 'filter',
        label: 'Reglas por comercio',
        hint: 'A qué categoría va siempre cada uno',
        onPress: () => router.push('/merchant-rules'),
      },
      {
        icon: 'repeat',
        label: 'Recurrentes',
        hint: 'Gastos e ingresos fijos',
        onPress: () => router.push('/recurring'),
      },
      {
        icon: 'receipt',
        label: 'Compras a plazo',
        hint: 'Pagos en cuotas',
        onPress: () => router.push('/installments'),
        feature: 'installments',
      },
      {
        icon: 'users',
        label: 'Personas',
        hint: 'Quién le debe a quién en gastos divididos',
        onPress: () => router.push('/balances'),
        feature: 'split_people',
      },
      {
        icon: 'swap',
        label: 'Monedas',
        hint: 'Moneda base y tasas de cambio',
        onPress: () => router.push('/currencies'),
      },
      {
        icon: 'bolt',
        label: 'Logros',
        hint: 'Racha sin gastos, fines de semana y badges',
        onPress: () => router.push('/achievements'),
      },
    ],
  },
  {
    id: 'planning',
    icon: 'calendar',
    label: 'Planificar',
    hint: 'Saldo, sueldo, cierre, pagos y deudas',
    tools: [
      {
        icon: 'trending',
        label: 'Saldo día a día',
        hint: 'Si te alcanza hasta el próximo ingreso',
        onPress: () => router.push('/daily-balance'),
      },
      {
        icon: 'swap',
        label: 'Repartir un ingreso',
        hint: 'Tu sueldo entre pagos, ahorro y libre',
        onPress: () => router.push('/split-income'),
      },
      {
        icon: 'calculator',
        label: '¿Me alcanza?',
        hint: 'Cómo quedás si hacés esta compra',
        onPress: () => router.push('/can-afford'),
      },
      {
        icon: 'calendar',
        label: 'Cierre de período',
        hint: 'Qué sobró y cómo ajustar el próximo',
        onPress: () => router.push('/period-review'),
      },
      {
        icon: 'repeat',
        label: 'Pagos fijos',
        hint: 'Cuánto suman al año y qué subió',
        onPress: () => router.push('/fixed-costs'),
      },
      {
        icon: 'card',
        label: 'Plan de deudas',
        hint: 'Cuál pagar primero y cuánto te ahorrás',
        onPress: () => router.push('/debt-plan'),
      },
      {
        icon: 'archive',
        label: 'Fondo de emergencia',
        hint: 'Cuántos meses cubren tus ahorros',
        onPress: () => router.push('/emergency-fund'),
      },
      {
        icon: 'calculator',
        label: 'Calculadoras',
        hint: 'Préstamos, ahorro e interés',
        onPress: () => Linking.openURL(MONEY_CALC_URL),
      },
    ],
  },
  {
    id: 'reports',
    icon: 'trending',
    label: 'Reportes',
    hint: 'El año, patrimonio, tendencias y tarjetas',
    tools: [
      {
        icon: 'calendar',
        label: 'Resumen del año',
        hint: 'En qué se fue el año y cómo quedaste',
        onPress: () => router.push('/year-review'),
      },
      {
        icon: 'bars',
        label: 'Tendencias',
        hint: 'Ingresos, gastos y qué categorías crecieron',
        onPress: () => router.push('/trends'),
      },
      {
        icon: 'trending',
        label: 'Patrimonio',
        hint: 'Evolución mes a mes',
        onPress: () => router.push('/net-worth-history'),
      },
      {
        icon: 'card',
        label: 'Estado de cuenta',
        hint: 'Cuánto debés en tus tarjetas',
        onPress: () => router.push('/statements'),
        feature: 'statements',
      },
      {
        icon: 'bolt',
        label: 'Chat de finanzas',
        hint: 'Preguntale a la IA por tu presupuesto, gastos y lo programado',
        onPress: () => router.push('/chat'),
      },
    ],
  },
  {
    id: 'data',
    icon: 'archive',
    label: 'Datos',
    hint: 'Importar, exportar, respaldar',
    tools: [
      {
        icon: 'inbox',
        label: 'Importaciones',
        hint: 'Correos bancarios por revisar',
        onPress: () => router.push('/imports'),
      },
      {
        icon: 'camera',
        label: 'Leer estado de cuenta',
        hint: 'Subí el PDF del banco: crea la cartera y sus movimientos',
        onPress: () => router.push('/statement-scan'),
      },
      {
        icon: 'upload',
        label: 'Importar Excel',
        hint: 'Plantilla para carga masiva',
        onPress: () => router.push('/import-excel'),
      },
      {
        icon: 'download',
        label: 'Exportar datos',
        hint: 'Descargá en CSV',
        onPress: () => router.push('/export'),
      },
      {
        icon: 'archive',
        label: 'Respaldo',
        hint: 'Descargar o restaurar todo el presupuesto',
        onPress: () => router.push('/backup'),
      },
      {
        icon: 'archive',
        label: 'Cuentas ocultas',
        hint: 'Ver y mostrar de nuevo las carteras que archivaste',
        onPress: () => router.push('/hidden-wallets'),
      },
      {
        icon: 'reset',
        label: 'Restablecer',
        hint: 'Borrar datos del presupuesto',
        onPress: () => router.push('/reset'),
        destructive: true,
      },
    ],
  },
  {
    id: 'more',
    icon: 'bolt',
    label: 'Más',
    hint: 'Ayuda, atajos y acerca de',
    tools: [
      {
        icon: 'bars',
        label: 'Ordenar Inicio',
        hint: 'Qué se ve en Inicio y en qué orden',
        onPress: () => router.push('/home-layout'),
      },
      {
        icon: 'info',
        label: 'Ayuda',
        hint: 'Cómo funciona cada cosa, y repasar el tour de bienvenida',
        onPress: () => router.push('/help'),
      },
      {
        icon: 'bolt',
        label: 'Atajos',
        hint: 'Agregar gastos desde Apple Shortcuts',
        onPress: () => router.push('/shortcuts'),
        feature: 'quick_add',
      },
      {
        icon: 'info',
        label: 'Acerca de',
        hint: 'Qué es esta app y quién la hace',
        onPress: () => router.push('/about'),
      },
      {
        icon: 'alert',
        label: 'Soporte',
        hint: 'Reportar un error, hacer una consulta o sugerir algo',
        onPress: () => router.push('/support'),
      },
    ],
  },
];

/** Las herramientas cuyo nombre o descripción tienen todas las palabras buscadas; las que
 * aciertan en el nombre van primero. `hasFeature` descarta las que el plan no trae. */
export function searchTools(query: string, hasFeature: (key: FeatureKey) => boolean = () => true): Tool[] {
  const words = normalizeText(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const matches = (text: string) => {
    const haystack = normalizeText(text);
    return words.every((w) => haystack.includes(w));
  };
  const found = TOOL_GROUPS.flatMap((g) => g.tools).filter(
    (t) => (!t.feature || hasFeature(t.feature)) && matches(`${t.label} ${t.hint}`),
  );
  return [...found.filter((t) => matches(t.label)), ...found.filter((t) => !matches(t.label))];
}
