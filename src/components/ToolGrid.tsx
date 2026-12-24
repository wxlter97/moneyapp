import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { haptics } from '@/lib/haptics';
import type { Tool } from '@/lib/toolGroups';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/** Herramientas en dos columnas: una carpeta o el resultado de buscar. */
export function ToolGrid({ tools }: { tools: Tool[] }) {
  const colors = useColors();
  return (
    <View className="-my-1 flex-row flex-wrap">
      {tools.map((tool) => (
        <View key={tool.label} className="w-1/2 p-1">
          <Pressable
            onPress={() => {
              haptics.tap();
              tool.onPress();
            }}
            accessibilityRole="button"
            className="flex-1 rounded-3xl bg-surface-2 p-3 active:opacity-60"
          >
            <Icon name={tool.icon} size={20} color={tool.destructive ? colors.expense : colors.text} />
            <Text className="text-text mt-2.5 text-sm" style={{ fontFamily: fonts.semibold }}>
              {tool.label}
            </Text>
            <Text className="text-text-muted mt-0.5 text-xs" numberOfLines={2}>
              {tool.hint}
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
