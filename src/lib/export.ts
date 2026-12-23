import * as DocumentPicker from 'expo-document-picker';
import { File as FSFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { Category, Transaction, Wallet } from '@/api/types';

const TYPE_LABEL: Record<Transaction['type'], string> = {
  income: 'ingreso',
  expense: 'gasto',
  transfer: 'transferencia',
};

function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV de transacciones (una fila por movimiento), ordenado por fecha. */
export function transactionsToCsv(
  transactions: Transaction[],
  categories: Map<string, Category>,
  wallets: Map<string, Wallet>,
): string {
  const header = [
    'fecha',
    'tipo',
    'categoria',
    'cartera',
    'cartera_destino',
    'monto',
    'moneda',
    'nota',
    'cuenta_presupuesto',
  ];
  const rows = [...transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) =>
      [
        t.date,
        TYPE_LABEL[t.type],
        t.category ? (categories.get(t.category)?.name ?? '') : '',
        wallets.get(t.wallet)?.name ?? '',
        t.to_wallet ? (wallets.get(t.to_wallet)?.name ?? '') : '',
        t.amount,
        t.currency,
        t.description ?? '',
        t.counts_toward_budget ? 'si' : 'no',
      ]
        .map(csvCell)
        .join(','),
    );
  return [header.join(','), ...rows].join('\n');
}

function saveOnWeb(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** En el teléfono no hay «descargas»: se abre la hoja de compartir, desde donde
 * se guarda en Archivos, se manda por correo, etc. */
async function shareOnNative(filename: string, content: string | Uint8Array, mime: string, UTI: string) {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new FSFile(Paths.cache, filename.replace(/[/\\:]/g, '-'));
  file.create({ overwrite: true });
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType: mime, UTI, dialogTitle: filename });
  // Son datos financieros: que no quede una copia. En Android la hoja contesta
  // antes de que la otra app termine de leer, así que ahí lo limpia el sistema.
  if (Platform.OS === 'ios' && file.exists) file.delete();
  return true;
}

/** Guarda un CSV: descarga en web, hoja de compartir en el teléfono. */
export async function saveCsvFile(filename: string, content: string): Promise<boolean> {
  // BOM de UTF-8: sin él, Excel abre mal los acentos.
  const text = `\uFEFF${content}`;
  if (Platform.OS !== 'web') {
    return shareOnNative(filename, text, 'text/csv', 'public.comma-separated-values-text');
  }
  saveOnWeb(filename, new Blob([text], { type: 'text/csv;charset=utf-8' }));
  return true;
}

/** Guarda un objeto como archivo `.json` legible (indentado). Sin BOM: algunos
 * parsers estrictos lo rechazan. */
export async function saveJsonFile(filename: string, data: unknown): Promise<boolean> {
  const text = JSON.stringify(data, null, 2);
  if (Platform.OS !== 'web') return shareOnNative(filename, text, 'application/json', 'public.json');
  saveOnWeb(filename, new Blob([text], { type: 'application/json;charset=utf-8' }));
  return true;
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Guarda un `.xlsx` ya armado por el servidor. */
export async function saveXlsxFile(filename: string, content: ArrayBuffer): Promise<boolean> {
  if (Platform.OS !== 'web') {
    return shareOnNative(filename, new Uint8Array(content), XLSX_MIME, 'org.openxmlformats.spreadsheetml.sheet');
  }
  saveOnWeb(filename, new Blob([content], { type: XLSX_MIME }));
  return true;
}

/** Archivo elegido para subir: `File` en web; en el teléfono, dónde quedó la copia. */
export type PickedUpload = File | { uri: string; name: string; type: string; size: number };

/** Abre el selector de archivos del sistema. `null` si se canceló. */
async function pickFile(accept: string, mime: string): Promise<PickedUpload | null> {
  if (Platform.OS !== 'web') {
    const result = await DocumentPicker.getDocumentAsync({ type: mime });
    const asset = result.assets?.[0];
    if (!asset) return null;
    return { uri: asset.uri, name: asset.name, type: asset.mimeType ?? mime, size: asset.size ?? 0 };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export const pickXlsxFile = () => pickFile('.xlsx', XLSX_MIME);

/** JSON del archivo elegido; `undefined` si se canceló, `null` si no es JSON válido. */
export async function pickJsonFile(): Promise<unknown> {
  const picked = await pickFile('application/json,.json', 'application/json');
  if (!picked) return undefined;
  try {
    const text = 'uri' in picked ? await new FSFile(picked.uri).text() : await picked.text();
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}
