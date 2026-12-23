import { Text, View } from 'react-native';

import { NotificationBell } from './NotificationBell';
import { OfflineBanner } from './OfflineBanner';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { fonts } from '@/theme/typography';

interface ScreenHeaderProps {
  /** Título grande de página (para pantallas sin cifra hero, ej. Herramientas). */
  title?: string;
}

/** Cabecera común: selector de workspace + campana + título grande opcional. */
export function ScreenHeader({ title }: ScreenHeaderProps) {
  return (
    <View className="gap-1 pb-2 pt-1">
      <View className="flex-row items-start justify-between">
        <WorkspaceSwitcher />
        <NotificationBell />
      </View>
      <OfflineBanner />
      {title ? (
        <Text
          className="text-text text-[34px] leading-[38px]"
          style={{ fontFamily: fonts.extrabold, letterSpacing: -0.5 }}
        >
          {title}
        </Text>
      ) : null}
    </View>
  );
}
