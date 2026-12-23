import { useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';

import { useImportTemplate, useImportTransactionsXlsx, useModuleDisabled } from '@/api/queries';
import type { TransactionImportResult } from '@/api/types';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProFeatureGate } from '@/components/ProFeatureGate';
import { haptics } from '@/lib/haptics';
import { pickXlsxFile, saveXlsxFile, type PickedUpload } from '@/lib/export';
import { fonts } from '@/theme/typography';

/**
 * Cuerpo de "Importar desde Excel", en `src/screens/` (no en `src/app/`)
 * para que `app/(app)/import-excel.tsx` pueda cargarlo con `lazy()` sin que
 * Expo Router también lo registre como su propia ruta.
 *
 * Carga masiva de transacciones vía plantilla de Excel: descargarla (con las
 * carteras/categorías reales de este presupuesto ya cargadas como
 * referencia) y subirla llena de vuelta. Las dos puntas del mismo flujo
 * viven en una sola pantalla -- no tendría sentido separarlas en dos
 * herramientas distintas.
 */
export default function ImportExcelScreen() {
  const template = useImportTemplate();
  const importXlsx = useImportTransactionsXlsx();
  const disabledMessage = useModuleDisabled('excel_import');

  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadedAs, setDownloadedAs] = useState<string | null>(null);

  const [picked, setPicked] = useState<PickedUpload | null>(null);
  const [result, setResult] = useState<TransactionImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  async function onDownloadTemplate() {
    setDownloadError(null);
    setDownloadedAs(null);
    try {
      const bytes = await template.mutateAsync();
      const name = 'plantilla-transacciones.xlsx';
      const ok = await saveXlsxFile(name, bytes);
      if (ok) {
        // En el teléfono, la hoja de compartir ya dice qué pasó con el archivo.
        if (Platform.OS === 'web') setDownloadedAs(name);
        haptics.success();
      } else {
        setDownloadError('No se pudo guardar el archivo en este dispositivo.');
      }
    } catch (err) {
      setDownloadError(errorMessage(err, 'No se pudo generar la plantilla.'));
    }
  }

  async function onPickFile() {
    setPicked(null);
    setResult(null);
    setImportError(null);
    const file = await pickXlsxFile();
    if (!file) return;
    setPicked(file);
    haptics.tap();
  }

  async function onImport() {
    if (!picked) return;
    setImportError(null);
    try {
      const data = await importXlsx.mutateAsync(picked);
      setResult(data);
      if (data.errors.length === 0) haptics.success();
      else haptics.warning();
    } catch (err) {
      haptics.error();
      setImportError(errorMessage(err, 'No se pudo importar el archivo.'));
    }
  }

  return (
    <ProFeatureGate feature="import_excel">
      <ScrollView contentContainerClassName="gap-4 py-3" keyboardShouldPersistTaps="handled">
        <Card title="1. Descargar la plantilla">
          <Text className="text-text-muted text-sm">
            Un archivo .xlsx con las columnas listas para llenar, más las carteras y
            categorías de este presupuesto (para que sepas qué nombres escribir). Trae 3
            filas de ejemplo: borralas antes de importar.
          </Text>

          <View className="mt-3">
              <Button
                label={Platform.OS === 'web' ? 'Descargar plantilla (.xlsx)' : 'Guardar o compartir plantilla'}
                variant="ghost"
                loading={template.isPending}
                onPress={onDownloadTemplate}
              />
            </View>

          {downloadedAs ? (
            <Text className="text-income mt-2 text-sm">Descargado: {downloadedAs}</Text>
          ) : null}
          {downloadError ? <Text className="text-expense mt-2 text-sm">{downloadError}</Text> : null}
        </Card>

        <Card title="2. Importar la plantilla llena">
          {disabledMessage ? (
            <Text className="text-warning text-sm">{disabledMessage}</Text>
          ) : (
            <View className="gap-3">
              <Button label="Elegir archivo…" variant="ghost" onPress={onPickFile} />

              {picked ? (
                <View className="gap-1 rounded-xl bg-surface-2 p-3">
                  <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                    {picked.name}
                  </Text>
                  <Text className="text-text-muted text-xs">
                    {(picked.size / 1024).toFixed(0)} KB
                  </Text>
                </View>
              ) : null}

              {picked ? (
                <Button
                  label="Importar"
                  loading={importXlsx.isPending}
                  onPress={onImport}
                />
              ) : null}
              {importError ? <Text className="text-expense text-sm">{importError}</Text> : null}
            </View>
          )}

          {result ? (
            <View className="mt-3 gap-2">
              <Text className="text-income text-sm" style={{ fontFamily: fonts.semibold }}>
                {result.created} {result.created === 1 ? 'transacción creada' : 'transacciones creadas'}
              </Text>
              {result.errors.length > 0 ? (
                <View className="gap-1.5 rounded-xl bg-expense/10 p-3">
                  <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                    {result.errors.length} {result.errors.length === 1 ? 'fila con error' : 'filas con error'}
                  </Text>
                  {result.errors.map((e) => (
                    <Text key={e.row} className="text-text-muted text-xs">
                      Fila {e.row}: {e.message}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </Card>
      </ScrollView>
    </ProFeatureGate>
  );
}
