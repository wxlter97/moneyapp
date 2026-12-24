import { useMemo } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { DragList } from '@/components/ui/DragList';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Screen } from '@/components/ui/Screen';
import { haptics } from '@/lib/haptics';
import { HOME_SECTIONS, orderSections } from '@/lib/homeSections';
import { useUIStore } from '@/store/ui';
import { useColors } from '@/theme';

const keyOf = (section: string) => section;

/** Qué se ve en Inicio y en qué orden. */
export default function HomeLayoutScreen() {
  const colors = useColors();
  const saved = useUIStore((s) => s.homeOrder);
  const hidden = useUIStore((s) => s.homeHidden);
  const setOrder = useUIStore((s) => s.setHomeOrder);
  const toggle = useUIStore((s) => s.toggleHomeSection);
  const order = useMemo(() => orderSections(saved), [saved]);

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Ordenar Inicio" />
      <ScrollView contentContainerClassName="gap-3 py-2 pb-8">
        <Text className="text-text-muted text-sm">
          Arrastrá para cambiar el orden y apagá lo que no uses. Se guarda en este dispositivo.
        </Text>
        <Card>
          <DragList
            data={order}
            keyExtractor={keyOf}
            itemHeight={56}
            onReorder={setOrder}
            renderItem={(section) => (
              <View className="h-14 flex-row items-center gap-3 pr-2">
                <Text
                  className={`flex-1 text-base ${hidden.includes(section) ? 'text-text-muted' : 'text-text'}`}
                  numberOfLines={1}
                >
                  {HOME_SECTIONS[section]}
                </Text>
                <Switch
                  value={!hidden.includes(section)}
                  onValueChange={() => {
                    haptics.selection();
                    toggle(section);
                  }}
                  accessibilityLabel={`Mostrar ${HOME_SECTIONS[section]}`}
                  trackColor={{ true: colors.primary, false: colors.surface2 }}
                  thumbColor="#FFFFFF"
                  // iOS lo pega arriba de la fila si no se le dice.
                  style={{ alignSelf: 'center' }}
                />
              </View>
            )}
          />
        </Card>
        <Text className="text-text-muted text-xs">
          Algunas sólo aparecen cuando hay algo que contar. El resumen del mes queda siempre arriba.
        </Text>
      </ScrollView>
    </Screen>
  );
}
