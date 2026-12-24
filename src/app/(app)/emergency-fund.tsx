import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useEmergencyFund, useUpdateWallet } from '@/api/queries';
import type { EmergencyFund } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Money } from '@/components/ui/Money';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatCoverage } from '@/lib/emergencyFund';
import { haptics } from '@/lib/haptics';
import { toNumber } from '@/lib/money';
import { notifyError } from '@/lib/notifyError';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

type Goal = '3' | '6';

/** Cuántos meses se podría vivir de los ahorros si dejara de entrar dinero. */
export default function EmergencyFundScreen() {
  const q = useEmergencyFund();
  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Fondo de emergencia" />
      <ScrollView contentContainerClassName="gap-4 py-2 pb-8">
        {q.isLoading ? (
          <LoadingState />
        ) : q.isLoadingError || !q.data ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : toNumber(q.data.monthly_expenses) <= 0 ? (
          <EmptyState
            title="Todavía no hay un mes completo"
            hint="Cuando cierres tu primer mes de gastos podré decirte cuántos cubren tus ahorros."
          />
        ) : (
          <Body data={q.data} />
        )}
      </ScrollView>
    </Screen>
  );
}

function Body({ data }: { data: EmergencyFund }) {
  const colors = useColors();
  const update = useUpdateWallet();
  // Se ve el cambio al tocar, sin esperar la respuesta.
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const counts = (w: EmergencyFund['wallets'][number]) => local[w.id] ?? w.is_emergency_fund;
  const [goal, setGoal] = useState<Goal>('3');
  const currency = data.base_currency;
  const monthly = toNumber(data.monthly_expenses);
  const saved = data.wallets
    .filter(counts)
    .reduce((sum, w) => sum + toNumber(w.balance), 0);
  const covered = saved / monthly;
  const target = monthly * Number(goal);
  const missing = Math.max(0, target - saved);

  return (
    <>
      <Card title="Si dejara de entrarte dinero">
        <Text className="text-text text-2xl" style={{ fontFamily: fonts.bold }}>
          Cubrís {formatCoverage(covered)}
        </Text>
        <Text className="text-text-muted mt-1 text-sm">
          Tenés <Money value={saved} currency={currency} tone="muted" /> apartados y gastás{' '}
          <Money value={monthly} currency={currency} tone="muted" /> al mes
          {data.months_averaged > 1 ? ` (promedio de ${data.months_averaged} meses)` : ''}.
        </Text>
      </Card>

      <Card title="Tu meta">
        <Segmented<Goal>
          value={goal}
          onChange={setGoal}
          options={[
            { value: '3', label: '3 meses' },
            { value: '6', label: '6 meses' },
          ]}
        />
        <View className="mt-4 gap-2">
          <ProgressBar progress={Math.min(1, saved / target)} tone="income" />
          <Text className="text-text-muted text-sm">
            {missing <= 0 ? (
              'Ya la tenés cubierta.'
            ) : (
              <>
                Te faltan <Money value={missing} currency={currency} />. Apartando{' '}
                <Money value={missing / 12} currency={currency} /> al mes llegás en un año.
              </>
            )}
          </Text>
          <Text className="text-text-muted text-xs">
            Tres meses suele alcanzar con un sueldo estable; seis, si tus ingresos cambian.
          </Text>
        </View>
      </Card>

      {data.wallets.length > 0 ? (
        <Card title="Qué ahorros cuentan">
          <Text className="text-text-muted mb-1 text-xs">
            Desmarcá los que son para otra cosa, como un viaje.
          </Text>
          {data.wallets.map((w) => {
            const on = counts(w);
            return (
              <Pressable
                key={w.id}
                onPress={() => {
                  haptics.selection();
                  setLocal((prev) => ({ ...prev, [w.id]: !on }));
                  update.mutate(
                    { id: w.id, input: { is_emergency_fund: !on } },
                    {
                      onError: (err) => {
                        setLocal((prev) => ({ ...prev, [w.id]: on }));
                        notifyError(err, 'No se pudo guardar.');
                      },
                    },
                  );
                }}
                disabled={update.isPending}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                className="min-h-[48px] flex-row items-center gap-3 active:opacity-60"
              >
                <View
                  className={`h-5 w-5 items-center justify-center rounded-md border ${
                    on ? 'border-primary bg-primary' : 'border-border'
                  }`}
                >
                  {on ? <Icon name="check" size={12} color={colors.primaryFg} /> : null}
                </View>
                <Text className="text-text flex-1 text-sm" style={{ fontFamily: fonts.semibold }}>
                  {w.name}
                </Text>
                <Money value={w.balance} currency={currency} className="text-sm" />
              </Pressable>
            );
          })}
        </Card>
      ) : (
        <Button label="Crear una cartera de ahorro" onPress={() => router.push('/wallet/new')} />
      )}
    </>
  );
}
