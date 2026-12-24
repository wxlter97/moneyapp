import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useConfirmManyImports } from '@/api/queries';
import type { EmailImportLog, Wallet } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Money } from '@/components/ui/Money';
import { formatShortDate } from '@/lib/date';
import { haptics } from '@/lib/haptics';
import { notifyError } from '@/lib/notifyError';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** «Comida · Tarjeta», o «Tarjeta → Apartamento · Alquiler» si es una transferencia. */
function destination(log: EmailImportLog, wallet: Wallet | undefined): string {
  const transfer = log.suggested_transfer;
  const parts = transfer
    ? [`${wallet?.name ?? ''} → ${transfer.to_wallet_name}`, transfer.category_name]
    : [log.suggested_category_name, wallet?.name];
  return parts.filter(Boolean).join(' · ');
}

/** Las importaciones sin nada que revisar, para confirmarlas de un toque. Se guarda
 * lo que se ve: el destino de cada fila viaja en el envío. */
export function ReadyImportsCard({
  logs,
  wallets,
  onReviewOneByOne,
  onDone,
}: {
  logs: EmailImportLog[];
  wallets: Wallet[];
  onReviewOneByOne: () => void;
  onDone: (result: { confirmed: number; skipped: number }) => void;
}) {
  const colors = useColors();
  const confirm = useConfirmManyImports();
  // Se guardan las desmarcadas: una que llega con la pantalla abierta entra marcada.
  const [excluded, setExcluded] = useState<string[]>([]);
  const chosen = logs.filter((l) => !excluded.includes(l.id));

  async function onConfirm() {
    try {
      const result = await confirm.mutateAsync(
        chosen.map((l) =>
          l.suggested_transfer
            ? { id: l.id, category: l.suggested_transfer.category, to_wallet: l.suggested_transfer.to_wallet }
            : { id: l.id, category: l.suggested_category },
        ),
      );
      haptics.success();
      onDone({ confirmed: result.confirmed.length, skipped: result.skipped.length });
    } catch (err) {
      notifyError(err, 'No se pudieron confirmar las importaciones.');
    }
  }

  return (
    <Card
      title="Listas para confirmar"
      action={
        <Pressable onPress={onReviewOneByOne} accessibilityRole="button" hitSlop={8} className="active:opacity-60">
          <Text className="text-text-muted text-sm">Una por una</Text>
        </Pressable>
      }
    >
      {logs.map((log, i) => {
        const on = !excluded.includes(log.id);
        const wallet = wallets.find((w) => w.id === log.wallet);
        return (
          <View
            key={log.id}
            className={`flex-row items-center gap-3 py-2.5 ${i > 0 ? 'border-t border-border/30' : ''}`}
          >
            <Pressable
              onPress={() => {
                haptics.selection();
                setExcluded((ids) => (on ? [...ids, log.id] : ids.filter((id) => id !== log.id)));
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Incluir ${log.extracted_merchant}`}
              hitSlop={10}
              className={`h-5 w-5 items-center justify-center rounded border ${
                on ? 'border-primary bg-primary' : 'border-border'
              }`}
            >
              {on ? <Icon name="check" size={13} color={colors.primaryFg} /> : null}
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.tap();
                router.push(`/import/${log.id}`);
              }}
              accessibilityRole="button"
              accessibilityHint="Abre la importación para corregirla"
              className={`min-w-0 flex-1 flex-row items-center gap-3 active:opacity-60 ${on ? '' : 'opacity-50'}`}
            >
              <View className="min-w-0 flex-1">
                <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
                  {log.extracted_merchant}
                </Text>
                <Text className="text-text-muted text-xs" numberOfLines={2}>
                  {[destination(log, wallet), log.extracted_date && formatShortDate(log.extracted_date)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Money value={log.extracted_amount} currency={wallet?.currency} className="text-sm font-semibold" />
            </Pressable>
          </View>
        );
      })}
      <View className="mt-3">
        <Button
          label={
            chosen.length === logs.length && logs.length > 1
              ? `Confirmar todas (${logs.length})`
              : `Confirmar ${chosen.length}`
          }
          disabled={chosen.length === 0}
          loading={confirm.isPending}
          onPress={onConfirm}
        />
      </View>
    </Card>
  );
}
