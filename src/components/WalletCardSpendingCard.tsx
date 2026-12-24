import { Text, View } from 'react-native';

import { useWalletCardSpending } from '@/api/queries';
import type { Wallet } from '@/api/types';
import { Money } from '@/components/ui/Money';
import { toNumber } from '@/lib/money';
import { fonts } from '@/theme/typography';

/** Cuánto salió con cada plástico de la cartera en el período (titular y adicionales). */
export function WalletCardSpendingCard({
  wallet,
  from,
  to,
}: {
  wallet: Wallet;
  from: string;
  to: string;
}) {
  const { data } = useWalletCardSpending(wallet.id, from, to);
  // Sin ningún correo que diga con cuál se pagó, no hay nada que repartir.
  if (!data?.cards.some((c) => c.count > 0)) return null;

  const rows = [
    ...data.cards.map((c) => ({
      key: c.last4,
      label: `···· ${c.last4}`,
      detail: c.label || (c.last4 === wallet.card_last4 ? 'Titular' : ''),
      total: c.total,
    })),
    ...(data.unknown.count > 0
      ? [{ key: 'unknown', label: 'Sin identificar', detail: '', total: data.unknown.total }]
      : []),
  ];
  const max = Math.max(...rows.map((r) => toNumber(r.total)));

  return (
    <View className="gap-3 rounded-3xl border border-border/60 bg-surface/95 p-4">
      <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
        Gasto por tarjeta
      </Text>
      {rows.map((r) => (
        <View key={r.key} className="gap-1.5">
          <View className="flex-row items-center gap-2">
            <Text className="text-text min-w-0 flex-1 text-sm" numberOfLines={1}>
              {r.label}
              {r.detail ? <Text className="text-text-muted"> {r.detail}</Text> : null}
            </Text>
            <Money value={r.total} currency={wallet.currency} className="text-sm font-semibold" />
          </View>
          <View className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <View
              className={`h-full rounded-full ${r.key === 'unknown' ? 'bg-border' : 'bg-primary'}`}
              style={{ width: `${max > 0 ? (toNumber(r.total) / max) * 100 : 0}%` }}
            />
          </View>
        </View>
      ))}
      <Text className="text-text-muted text-[11px]">
        {data.unknown.count > 0
          ? 'Incluye transferencias. Sin identificar: ningún correo del banco dice con cuál se pagó.'
          : 'Incluye transferencias.'}
      </Text>
    </View>
  );
}
