import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useMyPlan } from '@/api/queries';
import { errorMessage } from '@/api/errors';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { SignOutButton } from '@/components/SignOutButton';
import { FormScroll } from '@/components/ui/FormScroll';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/store/auth';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

/**
 * Herramientas → Cuenta → Perfil: quién sos y, si tu cuenta es de
 * usuario/contraseña, la opción de vincular Google (Capa 4) para poder
 * entrar también con "Continuar con Google" -- nunca crea una cuenta nueva,
 * solo la propia sesión activa lo hace (ver `GoogleLinkView` en el backend).
 */
export default function AccountScreen() {
  const colors = useColors();
  const user = useAuthStore((s) => s.user);
  const updateName = useAuthStore((s) => s.updateName);
  const myPlan = useMyPlan();
  const [editingName, setEditingName] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  async function onSaveName() {
    setSavingName(true);
    setNameError(null);
    try {
      await updateName(firstName.trim(), lastName.trim());
      haptics.success();
      setEditingName(false);
    } catch (err) {
      haptics.error();
      setNameError(errorMessage(err, 'No se pudo guardar el nombre.'));
    } finally {
      setSavingName(false);
    }
  }
  // Cualquier plan que no sea el default (gratis) es pago -- hay más de uno
  // (Plus, Pro), así que no alcanza con mirar si el code es 'pro'.
  const currentPlan = myPlan.data?.plan;
  const isPaid = currentPlan != null && !currentPlan.is_default;

  if (!user) return null;

  const initials = (user.first_name?.[0] ?? user.username[0] ?? '?').toUpperCase();
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ');

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Perfil" />

      <FormScroll contentContainerClassName="gap-4 py-2">
        <Card>
          <View className="items-center gap-3 py-2">
            {user.profile_photo_url ? (
              <Image
                source={{ uri: user.profile_photo_url }}
                className="h-16 w-16 rounded-full"
              />
            ) : (
              <View
                className="h-16 w-16 items-center justify-center rounded-full"
                style={{ backgroundColor: colors.primary }}
              >
                <Text className="text-primary-fg text-lg" style={{ fontFamily: fonts.bold }}>
                  {initials}
                </Text>
              </View>
            )}
            <View className="items-center">
              <Text className="text-text text-lg" style={{ fontFamily: fonts.bold }}>
                {fullName || user.username}
              </Text>
              <Text className="text-text-muted text-xs">{user.email}</Text>
            </View>
            {!editingName ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  setFirstName(user.first_name ?? '');
                  setLastName(user.last_name ?? '');
                  setNameError(null);
                  setEditingName(true);
                }}
                accessibilityRole="button"
                className="active:opacity-60"
              >
                <Text className="text-primary text-sm" style={{ fontFamily: fonts.semibold }}>
                  {fullName ? 'Cambiar nombre' : 'Agregar tu nombre'}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {editingName ? (
            <View className="gap-3 pt-2">
              <Text className="text-text-muted text-xs">
                Es el nombre que ven los demás en un presupuesto compartido.
              </Text>
              <TextField label="Nombre" value={firstName} onChangeText={setFirstName} maxLength={150} autoFocus />
              <TextField label="Apellido" value={lastName} onChangeText={setLastName} maxLength={150} />
              {nameError ? <Text className="text-expense text-xs">{nameError}</Text> : null}
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button label="Cancelar" variant="ghost" onPress={() => setEditingName(false)} />
                </View>
                <View className="flex-1">
                  <Button label="Guardar" loading={savingName} onPress={onSaveName} />
                </View>
              </View>
            </View>
          ) : null}
        </Card>

        <Card title="Plan">
          <View className="flex-row items-center gap-3">
            <View
              className="h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: isPaid ? colors.primary : colors.surface2 }}
            >
              <Icon name="star" size={16} color={isPaid ? colors.primaryFg : colors.textMuted} />
            </View>
            <View className="flex-1">
              <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
                {myPlan.isLoading ? 'Cargando...' : isPaid ? currentPlan!.name : 'Gratis'}
              </Text>
            </View>
            <Button
              label={isPaid ? 'Gestionar' : 'Ver planes'}
              variant="ghost"
              onPress={() => router.push('/pro')}
            />
          </View>
        </Card>

        <Card title="Contraseña">
          <Text className="text-text-muted text-sm leading-5">
            {user.has_password
              ? 'Usá tu usuario y esta contraseña para entrar, además de (o en vez de) Google.'
              : 'Tu cuenta entra solo con "Continuar con Google" -- todavía no tiene contraseña.'}
          </Text>
          <View className="mt-3">
            <Button
              label={user.has_password ? 'Cambiar contraseña' : 'Agregar contraseña'}
              variant="ghost"
              onPress={() => router.push('/password')}
            />
          </View>
        </Card>

        <Card title="Cuenta de Google">
          {user.google_linked ? (
            <View className="flex-row items-center gap-2 py-1">
              <Icon name="check" size={16} color={colors.income} />
              <Text className="text-text-muted flex-1 text-sm leading-5">
                Vinculada -- también podés entrar con &quot;Continuar con Google&quot;
                usando {user.email}.
              </Text>
            </View>
          ) : (
            <View className="gap-3">
              <Text className="text-text-muted text-sm leading-5">
                Vinculá tu cuenta de Google ({user.email}) para poder entrar
                también con &quot;Continuar con Google&quot;, sin perder tu contraseña
                actual.
              </Text>
              <GoogleSignInButton mode="link" />
            </View>
          )}
        </Card>

        <SignOutButton />

        <Card title="Zona de peligro">
          <Text className="text-text-muted mb-3 text-sm leading-5">
            Borrar tu cuenta es permanente -- se lleva todo presupuesto que sea sólo tuyo.
          </Text>
          <Button
            label="Borrar cuenta"
            variant="ghost"
            onPress={() => router.push('/delete-account')}
          />
        </Card>
      </FormScroll>
    </Screen>
  );
}
