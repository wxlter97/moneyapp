import { ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { useMyPlan } from '@/api/queries';
import { ToolGrid } from '@/components/ToolGrid';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Screen } from '@/components/ui/Screen';
import { TOOL_GROUPS } from '@/lib/toolGroups';

/** Una carpeta de Herramientas (ver `TOOL_GROUPS`): el mismo grid de tiles
 * que antes vivía suelto en la pantalla principal, acotado a este grupo.
 * Los tiles con `tool.feature` que el plan efectivo no tiene se ocultan acá
 * -- mismo plan ya en caché de `useMyPlan` (sin pedirlo de nuevo), sin
 * parpadeo: mientras carga no se descarta ningún tile (fail-open, igual
 * que `useHasFeature`). */
export default function ToolGroupScreen() {
  const { group: groupId } = useLocalSearchParams<{ group: string }>();
  const group = TOOL_GROUPS.find((g) => g.id === groupId);
  const myPlan = useMyPlan();
  const planFeatures = myPlan.data?.plan?.features;
  const tools = (group?.tools ?? []).filter(
    (tool) => !tool.feature || !planFeatures || Boolean(planFeatures[tool.feature])
  );

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title={group?.label ?? 'Herramientas'} />
      <ScrollView contentContainerClassName="py-2">
        {/* Sin fundido escalonado por tile (`FadeInView`): esta carpeta se
            entra y se sale todo el tiempo, así que el goteo se repetía cada
            vez en vez de verse una sola vez. */}
        <ToolGrid tools={tools} />
      </ScrollView>
    </Screen>
  );
}
