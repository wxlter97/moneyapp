import { useEffect } from 'react';

import { useBudgetReport, useMonthForecast } from '@/api/queries';
import { periodExpiry, summaryWidgetProps } from '@/lib/widgetData';
import { useAccentStore } from '@/store/accent';
import { useUIStore } from '@/store/ui';
import { useWorkspaceStore } from '@/store/workspace';
import { resolveAccent } from '@/theme/accents';
import { registrarWidget } from './RegistrarWidget';
import { resumenWidget } from './ResumenWidget';

/** Pasa a los widgets lo último que cargó la app: ellos no consultan al servidor. */
export function WidgetSync() {
  const { data: report, dataUpdatedAt } = useBudgetReport();
  const { data: forecast } = useMonthForecast();
  const workspace = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId)?.name ?? '');
  const hideAmounts = useUIStore((s) => s.hideAmounts);
  const accentId = useAccentStore((s) => s.accent);
  const customHex = useAccentStore((s) => s.customHex);

  useEffect(() => {
    const shades = resolveAccent(accentId, customHex);
    const accent = { accentLight: shades.light.primary, accentDark: shades.dark.primary };
    registrarWidget.updateSnapshot(accent);
    if (!report) return;
    const props = summaryWidgetProps({
      report,
      forecast,
      workspace,
      hideAmounts,
      updatedAt: new Date(dataUpdatedAt),
      accent,
    });
    const expired = { ...accent, message: 'Empezó otro período. Abrí la app para actualizar.' };
    const expiry = periodExpiry(report);
    const now = new Date();
    resumenWidget.updateTimeline(
      expiry <= now
        ? [{ date: now, props: expired }]
        : [
            { date: now, props },
            { date: expiry, props: expired },
          ],
    );
  }, [report, dataUpdatedAt, forecast, workspace, hideAmounts, accentId, customHex]);

  return null;
}
