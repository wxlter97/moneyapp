/** @jsxImportSource react */
import { AccessoryWidgetBackground, Image, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { AccentProps } from '@/lib/widgetData';

/** Abre «Agregar transacción». Ver las reglas de estas funciones en `ResumenWidget`. */
const Registrar = (props: Partial<AccentProps>, env: WidgetEnvironment) => {
  'widget';

  const dark = env.colorScheme === 'dark';
  const root = [
    containerBackground(dark ? '#111111' : '#FFFFFF', 'widget'),
    widgetURL('budget:///transaction/new'),
  ];

  if (env.widgetFamily === 'accessoryCircular') {
    return (
      <ZStack modifiers={root}>
        <AccessoryWidgetBackground />
        <Image systemName="plus" size={24} />
      </ZStack>
    );
  }

  const accent = (dark ? props.accentDark : props.accentLight) ?? (dark ? '#FFDB00' : '#7A5C00');
  return (
    <VStack spacing={10} modifiers={root}>
      <Image systemName="plus.circle.fill" size={52} color={accent} />
      <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(dark ? '#F4F3EF' : '#111111')]}>
        Registrar gasto
      </Text>
    </VStack>
  );
};

export const registrarWidget = createWidget<Partial<AccentProps>>('Registrar', Registrar);
