import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ModalHeader } from '@/components/ui/ModalHeader';
import { Screen } from '@/components/ui/Screen';
import { haptics } from '@/lib/haptics';
import { useColors } from '@/theme';
import { fonts } from '@/theme/typography';

interface FaqSection {
  title: string;
  body: string;
}

const SECTIONS: FaqSection[] = [
  {
    title: 'Presupuestos y miembros',
    body:
      'Un "presupuesto" (workspace) es un espacio con sus propias carteras, categorías y movimientos. Podés tener más de uno (Casa, Viaje, Negocio) y cambiar entre ellos desde el selector del encabezado. Invitar gente (Herramientas → Miembros) lo vuelve compartido: todos ven y cargan movimientos en las carteras que no sean privadas. Solo el dueño puede invitar, echar miembros o borrar el presupuesto entero.',
  },
  {
    title: 'Carteras',
    body:
      'Cada cuenta, tarjeta de crédito/débito, efectivo o meta de ahorro es una cartera. Una tarjeta de crédito puede tener plásticos adicionales asociados, y una cartera puede tener "hijas" (por ejemplo, dividir una tarjeta compartida entre titular y adicional). Marcarla como privada la oculta para el resto de los miembros del presupuesto.',
  },
  {
    title: 'Categorías y etiquetas',
    body:
      'Las categorías se organizan en grupos (Vivienda, Comida...) con subcategorías asignables adentro -- ya vienen armadas por defecto, se editan en Herramientas → Categorías. Las etiquetas son transversales: agrupan gasto que cruza categorías (por ejemplo, "Viaje a Playa" con transporte, comida y hospedaje a la vez).',
  },
  {
    title: 'Cargar movimientos',
    body:
      'A mano con el botón "+". Automático reenviando el aviso de compra de tu banco a tu dirección de Importaciones (Herramientas → Importaciones tiene la dirección y una guía por proveedor de correo) -- cada correo queda pendiente de tu confirmación antes de crear el movimiento, salvo que una de tus reglas (Herramientas → Reglas por comercio) pida registrarlo sin preguntarte. También se puede cargar en bloque desde una planilla Excel (Herramientas → Importar Excel).',
  },
  {
    title: 'Recurrentes y compras a plazo',
    body:
      'Un gasto o ingreso recurrente (alquiler, sueldo, una suscripción) genera su movimiento solo en cada fecha de vencimiento. Una compra a plazo reparte un monto grande en cuotas -- no genera un movimiento por cuota, pero sí calcula cuánto entra en cada estado de cuenta.',
  },
  {
    title: 'Tarjetas: cuánto pagar',
    body:
      'Con el día de corte y la fecha límite configurados, cada tarjeta dice en una frase qué toca: "Pagá $X antes del 20" (el total del estado: pagarlo a tiempo = 0 intereses), "Vencido: pagá $X hoy", o "Listo hasta el próximo corte". Lo comprado después del corte va al estado siguiente. "Pagar todo" suma eso también, sin adelantar cuotas de compras a plazo: deja la tarjeta al día por completo. El mínimo solo evita el recargo; el resto genera intereses.',
  },
  {
    title: 'Presupuesto por categoría',
    body:
      'Ponele un límite mensual a cualquier categoría (o grupo) desde la pestaña Presupuesto, y seguí cuánto llevás gastado contra ese límite. Podés activar un aviso cuando una categoría se acerca a agotarlo (Herramientas → Notificaciones).',
  },
  {
    title: 'Cierre de período y del año',
    body:
      'Al terminar el mes, Herramientas → Planificar → Cierre de período muestra cuánto entró, en qué te pasaste y qué sobró, y te sugiere un presupuesto para cada categoría según lo que gastaste en los últimos tres. Desmarcá lo que no quieras y aplicá el resto. Desde ahí también podés pasar a ahorro lo que sobró: se descuenta solo de lo acumulado. Resumen del año (en Reportes) hace lo mismo con los doce meses.',
  },
  {
    title: 'Saldo día a día y repartir el sueldo',
    body:
      'Saldo día a día (Herramientas → Planificar) suma tus ingresos y pagos programados y tu gasto habitual, y te muestra cuál va a ser el día más justo antes de que te vuelva a entrar dinero. Repartir un ingreso te propone cuánto dejar para esos pagos, cuánto apartar para tus metas o deudas y cuánto te queda libre por día. Las dos necesitan que tengas tu sueldo y tus pagos en Recurrentes.',
  },
  {
    title: 'Ordenar Inicio',
    body:
      'Al final de Inicio, "Ordenar Inicio" te deja arrastrar las secciones y apagar las que no uses. Se guarda en cada dispositivo.',
  },
  {
    title: 'Pagos fijos y gastos anuales',
    body:
      'Pagos fijos (Herramientas → Planificar) suma tus recurrentes al mes y al año, y avisa cuando uno cobra más que antes. Lo que se paga una vez al año, como un seguro, se puede "Apartar": cada período se suma una parte al presupuesto de su categoría y se acumula ahí hasta que toque pagarlo.',
  },
  {
    title: 'Deudas y fondo de emergencia',
    body:
      'Plan de deudas calcula cuándo terminás de pagar y cuántos intereses te ahorrás si ponés algo más cada mes. Podés empezar por la tasa más alta (cuesta menos) o por la deuda más chica (terminás una antes). Con "Seguir este plan" la app programa el pago extra y te dice cada mes si vas adelantado o atrasado. Fondo de emergencia te dice cuántos meses de gastos cubren tus ahorros.',
  },
  {
    title: 'Seguridad',
    body:
      'Bloqueo con PIN o Face ID/Touch ID al volver del segundo plano (Herramientas → Seguridad), y verificación en dos pasos (2FA) para el inicio de sesión con tu app de autenticación favorita. Ninguno de los dos es obligatorio, pero se recomiendan si compartís el celular o el presupuesto tiene movimientos sensibles.',
  },
  {
    title: 'Respaldo y exportar',
    body:
      'Descargá un respaldo completo del presupuesto (carteras, categorías, etiquetas, movimientos) en JSON para guardarlo o restaurarlo después -- restaurar borra todo lo que había antes de traer el respaldo. Para uso puntual, exportar a CSV es más simple y no se puede restaurar.',
  },
];

function FaqItem({ section, open, onToggle }: { section: FaqSection; open: boolean; onToggle: () => void }) {
  const colors = useColors();
  return (
    <View>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="flex-row items-center justify-between py-3 active:opacity-60"
      >
        <Text className="text-text flex-1 pr-3 text-sm" style={{ fontFamily: fonts.semibold }}>
          {section.title}
        </Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <Text className="text-text-muted pb-3 text-sm leading-5">{section.body}</Text>
      ) : null}
    </View>
  );
}

/**
 * Herramientas → Ayuda: referencia siempre disponible (a diferencia del tour
 * de bienvenida, que se ve una sola vez) -- FAQ por tema, para consultar
 * cuando haga falta, no un recorrido forzado.
 */
export default function HelpScreen() {
  const colors = useColors();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <Screen edges={['top', 'bottom']}>
      <ModalHeader title="Ayuda" />
      <ScrollView contentContainerClassName="gap-4 py-2">
        <Pressable
          onPress={() => {
            haptics.tap();
            router.push('/onboarding');
          }}
          accessibilityRole="button"
          className="flex-row items-center justify-between rounded-2xl bg-surface-2 px-4 py-3.5 active:opacity-70"
        >
          <Text className="text-text text-sm" style={{ fontFamily: fonts.semibold }}>
            Ver el tour de bienvenida de nuevo
          </Text>
          <Icon name="chevron-right" size={16} color={colors.textMuted} />
        </Pressable>

        <Card>
          {SECTIONS.map((section, i) => (
            <View key={section.title}>
              {i > 0 ? <View className="h-px bg-border/30" /> : null}
              <FaqItem
                section={section}
                open={openIndex === i}
                onToggle={() => {
                  haptics.selection();
                  setOpenIndex((cur) => (cur === i ? null : i));
                }}
              />
            </View>
          ))}
        </Card>
      </ScrollView>
    </Screen>
  );
}
