import { useState } from 'react';
import { Platform, ScrollView, Text } from 'react-native';

import { useTransactions } from '@/api/queries';
import { useCategoryMap, useWalletMap } from '@/api/queries/lookups';
import { Button } from '@/components/ui/Button';
import { ProFeatureGate } from '@/components/ProFeatureGate';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { saveCsvFile, transactionsToCsv } from '@/lib/export';
import { todayISO } from '@/lib/date';

const SAVE_VERB = Platform.OS === 'web' ? 'Descargar' : 'Guardar o compartir';

/**
 * Cuerpo de "Exportar datos", en `src/screens/` (no en `src/app/`) para que
 * `app/(app)/export.tsx` pueda cargarlo con `lazy()` sin que Expo Router
 * también lo registre como su propia ruta.
 */
export default function ExportScreen() {
  const txQuery = useTransactions();
  const { map: categories } = useCategoryMap();
  const { map: wallets } = useWalletMap();
  const [done, setDone] = useState<string | null>(null);

  const items = txQuery.data ?? [];

  async function onDownload() {
    const csv = transactionsToCsv(items, categories, wallets);
    const name = `budget-transacciones-${todayISO()}.csv`;
    try {
      const ok = await saveCsvFile(name, csv);
      // En el teléfono, la hoja de compartir ya dice qué pasó con el archivo.
      setDone(!ok ? 'error' : Platform.OS === 'web' ? name : null);
    } catch {
      setDone('error');
    }
  }

  return (
    <ProFeatureGate feature="export">
      <ScrollView contentContainerClassName="gap-4 py-3">
        {txQuery.isLoading ? (
          <LoadingState />
        ) : txQuery.isLoadingError ? (
          <ErrorState error={txQuery.error} onRetry={txQuery.refetch} />
        ) : (
          <>
            <Text className="text-text-muted text-sm">
              Llevate todas tus transacciones ({items.length}) en un archivo CSV, con
              fecha, tipo, categoría, cartera, monto y nota.
            </Text>

            <Button
                label={`${SAVE_VERB} CSV (${items.length})`}
                disabled={items.length === 0}
                onPress={onDownload}
              />

            {done && done !== 'error' ? (
              <Text className="text-income text-sm">Descargado: {done}</Text>
            ) : null}
            {done === 'error' ? (
              <Text className="text-expense text-sm">No se pudo generar el archivo.</Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </ProFeatureGate>
  );
}
