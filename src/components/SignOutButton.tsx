import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { useAuthStore } from '@/store/auth';

/** Cerrar sesión, con confirmación en línea (Alert.alert no existe en web). */
export function SignOutButton() {
  const signOut = useAuthStore((s) => s.signOut);
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return <Button label="Cerrar sesión" variant="ghost" onPress={() => setConfirming(true)} />;
  }
  return (
    <View className="gap-3 rounded-2xl bg-surface-2 p-3">
      <Text className="text-text text-center text-sm">¿Cerrar sesión en este dispositivo?</Text>
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label="Cancelar" variant="ghost" onPress={() => setConfirming(false)} />
        </View>
        <View className="flex-1">
          <Button label="Cerrar sesión" onPress={signOut} />
        </View>
      </View>
    </View>
  );
}
