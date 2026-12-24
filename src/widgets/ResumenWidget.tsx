/** @jsxImportSource react */
// Sin el `jsxImportSource` de NativeWind: el widget no corre en React Native.
import { HStack, Image, Link, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  lineLimit,
  minimumScaleFactor,
  privacySensitive,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { SummaryWidgetProps } from '@/lib/widgetData';

/**
 * Lo que queda del presupuesto. La función se compila aparte y corre en la
 * extensión: no puede usar nada de afuera de ella, ni constantes de este archivo.
 * Antes de abrir la app por primera vez llega sin props.
 */
const Resumen = (props: Partial<SummaryWidgetProps>, env: WidgetEnvironment) => {
  'widget';

  const dark = env.colorScheme === 'dark';
  const lock = env.widgetFamily === 'accessoryRectangular';
  const text = dark ? '#F4F3EF' : '#111111';
  const muted = dark ? '#8C8C86' : '#63625B';
  const danger = dark ? '#E5503B' : '#C43D28';
  const accent = (dark ? props.accentDark : props.accentLight) ?? (dark ? '#FFDB00' : '#7A5C00');
  const root = [
    containerBackground(dark ? '#111111' : '#FFFFFF', 'widget'),
    widgetURL('budget:///dashboard'),
  ];

  if (!props.amount) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={root}>
        <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(text)]}>porksupuesto</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>
          {props.message ?? 'Abrí la app para ver tu resumen.'}
        </Text>
      </VStack>
    );
  }

  const bar =
    props.progress == null ? null : (
      <ProgressView value={props.progress} modifiers={[tint(props.over ? danger : accent)]} />
    );

  if (lock) {
    return (
      <VStack alignment="leading" spacing={2} modifiers={root}>
        <Text modifiers={[font({ size: 12 }), lineLimit(1)]}>{props.title ?? ''}</Text>
        <Text
          modifiers={[font({ size: 20, weight: 'bold' }), lineLimit(1), minimumScaleFactor(0.6), privacySensitive()]}
        >
          {props.amount}
        </Text>
        {bar}
      </VStack>
    );
  }

  const main = (
    <VStack alignment="leading" spacing={4}>
      <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(muted), lineLimit(1)]}>
        {props.workspace ?? ''}
      </Text>
      <Spacer minLength={0} />
      <Text modifiers={[font({ size: 13 }), foregroundStyle(text), lineLimit(1)]}>{props.title ?? ''}</Text>
      <Text
        modifiers={[
          font({ size: 26, weight: 'bold' }),
          foregroundStyle(props.over ? danger : text),
          lineLimit(1),
          minimumScaleFactor(0.5),
          privacySensitive(),
        ]}
      >
        {props.amount}
      </Text>
      {bar}
      <Text
        modifiers={[font({ size: 11 }), foregroundStyle(muted), lineLimit(1), minimumScaleFactor(0.7), privacySensitive()]}
      >
        {props.detail ?? ''}
      </Text>
      <Text modifiers={[font({ size: 10 }), foregroundStyle(muted), lineLimit(1), minimumScaleFactor(0.7)]}>
        {props.updated ?? ''}
      </Text>
    </VStack>
  );

  if (env.widgetFamily !== 'systemMedium') {
    return (
      <HStack spacing={0} modifiers={root}>
        {main}
        <Spacer minLength={0} />
      </HStack>
    );
  }

  return (
    <HStack spacing={16} modifiers={root}>
      {main}
      <Spacer minLength={0} />
      <VStack alignment="trailing" spacing={4}>
        <Link destination="budget:///transaction/new">
          <Image systemName="plus.circle.fill" size={38} color={accent} />
        </Link>
        <Spacer minLength={0} />
        <Text modifiers={[font({ size: 13 }), foregroundStyle(text), lineLimit(1)]}>
          {props.daily ? 'Podés gastar por día' : ''}
        </Text>
        <Text
          modifiers={[
            font({ size: 18, weight: 'semibold' }),
            foregroundStyle(text),
            lineLimit(1),
            minimumScaleFactor(0.6),
            privacySensitive(),
          ]}
        >
          {props.daily ?? ''}
        </Text>
      </VStack>
    </HStack>
  );
};

export const resumenWidget = createWidget<Partial<SummaryWidgetProps>>('Resumen', Resumen);
