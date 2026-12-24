# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).
Versionado manual: cada release que cambia algo de cara al usuario se
bumpea a mano acá y en `package.json`/`app.json`, en el mismo commit/PR que
trae el cambio. Es independiente de la versión del backend
(`budget-app-django`, que tiene su propio changelog).

La versión visible en la app está en Ajustes → Acerca de.

## [1.28.0] - 2026-12-24

### Agregado
- Saldo día a día (Herramientas → Planificar, y en Inicio): con cuánto terminás cada uno de los próximos 30 días y cuál es el más justo antes de tu próximo ingreso.
- Repartir un ingreso: cuánto dejar para tus pagos, cuánto apartar para ahorro y deudas, y cuánto te queda libre por día. Inicio lo sugiere cuando te entra dinero.
- Plan de deudas: «Seguir este plan» anota el pago extra cada mes y te dice si vas al día, adelantado o atrasado.
- Cierre de período: pasar a ahorro lo que sobró, en un paso. Se descuenta de lo acumulado.
- Presupuesto: «Volver a calcular lo acumulado» a partir de tus presupuestos y gastos, viendo antes qué cambia.
- Ordenar Inicio: arrastrá las secciones y apagá las que no uses.

### Cambiado
- «Análisis» ahora son dos grupos: Planificar y Reportes. Monedas pasó a Organización y Leer estado de cuenta a Datos.
- Al ajustar el presupuesto, lo que apartás para un pago se ve aparte y ya no se borra sin querer.
- Qué ahorros cuentan para emergencias se guarda en tu cuenta, no en cada dispositivo. Si habías desmarcado alguno, hay que hacerlo de nuevo.

### Corregido
- El cierre de un período ya cerrado podía mostrar el sobrante duplicado.
- Web: los campos de monto mostraban dos bordes al escribir.

## [1.27.0] - 2026-12-24

### Agregado
- Fondo de emergencia (Herramientas → Análisis): cuántos meses de gastos cubren tus ahorros y cuánto te falta para llegar a tres o seis. Vos elegís qué ahorros cuentan.
- Resumen del año: cuánto entró y gastaste, mes a mes, en qué se fue y tus gastos más grandes. Aparece en Inicio del 26 de diciembre al 15 de enero.
- Herramientas: un buscador, por nombre o por lo que hacen.
- Ayuda: cierre de período, pagos fijos, deudas y fondo de emergencia.

### Cambiado
- Inicio explica qué es la cifra grande: todo lo que tenés menos lo que debés.
- «Nueva categoría» está junto a la lista de categorías, no debajo de la cartera.
- Las descripciones de las herramientas se leen completas en dos líneas.

### Corregido
- El lector de pantalla leía los gastos del mes con un «más» adelante.
- iPhone: lo escrito en los buscadores quedaba más abajo que el ícono.

## [1.26.0] - 2026-12-24

### Agregado
- Cierre de período (Herramientas → Análisis): cuánto entró y gastaste, dónde te pasaste, qué sobró para pasarlo a ahorro, y un presupuesto sugerido por categoría que aplicás con un toque. Aparece en Inicio la primera semana del mes.
- Pagos fijos: cuánto suman tus recurrentes al mes y al año, con aviso cuando uno sube de precio.
- Gastos anuales: «Apartar» suma cada mes una parte al presupuesto de su categoría, para que el seguro o la matrícula no caigan de golpe.
- Plan de deudas: cuál pagar primero, cuándo terminás y cuánto ahorrás en intereses según lo que puedas poner de más.

## [1.25.0] - 2026-12-24

### Agregado
- Presupuesto: «Cubrir» en una categoría excedida le pasa lo que le sobra a otra. Vale sólo para ese período y se puede deshacer.
- Presupuesto: una marca en la barra muestra por dónde irías gastando parejo, según el día.
- Presupuesto: lo gastado fuera del presupuesto se muestra aparte.

### Cambiado
- Cada categoría dice cuánto te queda o por cuánto te pasaste. Usar justo el 100% es «Completo», ya no sale en rojo, y lo que no tiene presupuesto va en gris con un botón para ponérselo.
- Lo excedido va primero, y las categorías sin gastos quedan plegadas.
- Una transferencia con categoría cuenta como gasto en todos lados. Antes salía en Presupuesto pero no en Inicio.
- Un reembolso baja el gasto que devuelve, en vez de sumar como ingreso.

### Corregido
- Lo acumulado de otros períodos cuenta en la barra y en lo disponible, y se va gastando.
- El aviso de haberte pasado llega aunque antes haya salido el de «casi agotado».
- Web: los botones de sólo ícono, como cerrar, se pueden tocar con más margen.
- iPhone: mover la barra de color de un tema personalizado, o de una cartera, cerraba la app. También reordenar carteras o categorías arrastrando.
- Al reordenar arrastrando, las filas ya no se revuelven un instante al soltar.
- Presupuesto: la parte que se pasa del límite se dibujaba con dientes en el iPhone. Ahora la barra sigue lisa y la marca del límite es neutra.
- Presupuesto: el nombre de una categoría sin presupuesto se partía a media palabra.

## [1.24.0] - 2026-12-24

### Agregado
- Las importaciones se confirman con el mismo formulario de registrar un movimiento: gasto, ingreso o transferencia, con etiquetas, recibo y todo lo demás.
- Las reglas por comercio también pueden transferir a una cartera, con categoría opcional. Se crean al confirmar una importación o en Reglas por comercio, y las siguientes llegan listas para confirmar juntas.
- Una regla puede limitarse a un monto exacto, a la cartera con la que se pagó, o a ambos. También a una sola tarjeta de la cartera, como una adicional, y ahí puede valer para cualquier comercio. Si calzan varias, gana la más específica.
- Una regla puede registrar sola lo que llega por correo: avisa y se puede deshacer. Si parece repetida o falta algo, queda por revisar.
- Aviso cuando un correo del banco no se pudo leer, para que no se pierda una compra.
- Gasto por tarjeta en las carteras con adicionales: cuánto salió con cada una en el mes o el estado de cuenta.
- Push cuando llega un correo del banco por revisar. Al tocarlo se abre esa importación. Se apaga en Notificaciones.
- iPhone: Notificaciones explica cómo recibir los push cuando la app instalada no los permite.

### Corregido
- iPhone: deslizar una hoja desde la manija para cerrarla podía cerrar toda la app.
- El número de la campanita se actualiza al confirmar o descartar una importación, sin esperar un minuto.

## [1.23.1] - 2026-12-24

### Corregido
- iPhone: la campanita de notificaciones no respondía al tocarla. Tampoco otros botones de solo ícono, como editar una cartera o cambiar de día.

## [1.23.0] - 2026-12-24

### Agregado
- Se pueden anotar movimientos sin conexión: quedan en el dispositivo y se envían solos cuando vuelve. Un aviso arriba dice cuántos faltan y permite verlos o descartarlos.
- iPhone: los pagos con Apple Pay hechos sin señal se guardan y se envían al abrir la app o con el siguiente pago. Nunca se registran dos veces.
- iPhone: después de cada pago, un aviso dice en qué categoría quedó. Al tocarlo se abre el gasto.
- Los gastos con la categoría adivinada llevan la marca «automático» y se pueden filtrar. Al guardarlos, se quita.
- iPhone: manteniendo presionado el aviso de un pago se cambia la categoría entre las más usadas, sin abrir la app. Si el pago quedó por revisar porque no se adivinó, al elegirla se registra.
- Cuadrar saldo: desde una cartera se escribe lo que dice el banco y la app muestra la diferencia, los movimientos que la pueden explicar (repetidos, al revés, en otra cartera, por revisar) y cómo registrar lo que falte.
- Lo anotado sin conexión cuenta desde ese momento en los saldos, el presupuesto, los totales y las listas, con la marca «sin enviar».
- Aviso cuando dejan de entrar los pagos de una cartera que se registraba sola. Se apaga en Notificaciones.

### Cambiado
- Un pago que parece repetido queda en Importaciones para decidir; antes se rechazaba. Ahí se puede guardar con «Es otra compra, guardar».

### Corregido
- Un pago en otra moneda se registraba con el mismo número en la moneda de la cartera. Ahora queda en Importaciones para poner el monto.
- Tocar un aviso con la app cerrada la abría sin ir a lo que avisaba.
- Los gastos del atajo por revisar ya no dependen de la importación por correo.

## [1.22.0] - 2026-12-23

### Agregado
- App del iPhone: los pagos con Apple Pay se pueden registrar solos con la acción «Registrar pago» de la app Atajos. Se activa por cartera en Herramientas → Atajos, sin copiar tokens ni direcciones, y el atajo se agrega casi armado: solo falta sumarle «Wallet».

## [1.21.0] - 2026-12-24

### Agregado
- Widgets para el iPhone: «Resumen» (lo que queda del presupuesto, también en la pantalla de bloqueo) y «Registrar gasto». Se actualizan al abrir la app y respetan «Ocultar montos».

## [1.20.0] - 2026-12-23

### Cambiado
- Atajos: nuevas instrucciones para registrar gastos solos con las notificaciones del banco (iOS 27) o con Wallet. El token y la dirección se copian listos para pegar.
- Si el atajo no reconoce el comercio, el gasto queda en Importaciones para elegir la categoría; antes se perdía.

## [1.19.0] - 2026-12-23

### Agregado
- La app abre sin internet: muestra lo último guardado (hasta 7 días) y avisa «Sin conexión». Para registrar movimientos hace falta conexión.
- App nativa: exportar CSV, guardar y restaurar respaldos, e importar desde Excel.

### Cambiado
- El botón «+» está al lado de la barra de abajo en todas las pestañas, y ya no tapa los montos.
- «Cerrar sesión» pasó a Herramientas y a Perfil. Al salir se borran los datos guardados en el dispositivo.
- Presupuesto: las metas de ahorro se separan en «Por categoría» y «Por cartera».
- App nativa: la letra y los espacios tienen el mismo tamaño que en la web.
- Recurrentes muestra primero la fecha del próximo cobro, que antes se cortaba.

### Corregido
- App nativa: en el modo oscuro no se leía «Pagar todo» ni «Registrar este pago» en el estado de cuenta.
- Texto e íconos blancos sobre el color de acento, que no se leían en amarillo.
- Si fallaba una actualización, la pantalla cambiaba los datos por un error.
- App nativa: los recibos en PDF no se abrían.
- El logo de inicio tenía un cuadro más oscuro alrededor.

## [1.18.0] - 2026-12-23

### Agregado
- Agregar transacción: «Guardar» queda siempre a la vista y dice qué falta completar. Se propone la última cartera que usaste.
- Aviso breve al guardar («Gasto guardado.», «Presupuesto guardado.»…).
- App nativa: el teclado numérico tiene «Listo» para cerrarlo.
- Bloqueo: después de 5 PIN equivocados hay que esperar, cada vez más, antes de volver a probar.

### Cambiado
- Todos los textos de la app tratan de vos.
- Los datos se actualizan al volver a la app, y el mes cambia solo si quedó abierta de un mes a otro.
- «Crear desde un estado de cuenta» aparece en Nueva cartera solo si la IA está activada.
- Dividir entre personas y Soporte se abren como diálogo en computadora, igual que las demás ventanas.

### Corregido
- Si eliminabas otro movimiento con «Deshacer» todavía a la vista, el primero no se borraba.
- Presupuesto: la etiqueta «LÍMITE» salía cortada.
- App nativa: deslizar un movimiento para eliminarlo dentro de una ventana abría el movimiento.
- App nativa: «Deshacer» quedaba escondido detrás de las ventanas abiertas.
- App nativa: el tema «Sistema» no seguía al iPhone.
- App nativa: los toques rápidos en el PIN y en el teclado de montos se perdían.
- App nativa: el teclado tapaba el campo que estabas escribiendo.
- App nativa: Agregar transacción mostraba dos teclados a la vez.
- App nativa: los textos se cortaban al cambiar el tamaño de letra del iPhone con la app abierta.

## [1.17.1] - 2026-12-23

### Agregado
- `npm run iphone` instala una versión de prueba de la app nativa en un iPhone con una cuenta gratuita de Apple. Dura 7 días y no incluye notificaciones push.

### Corregido
- App nativa: se cerraba al abrir en iOS 27.
- App nativa: el modo oscuro no cambiaba los colores y algunos textos no se leían.
- App nativa: Face ID se pide solo al volver a la app, sin tocar «Reintentar Face ID».
- App nativa: el bloqueo también tapa las ventanas abiertas, y el contenido se oculta en el selector de apps.
- App nativa: la pestaña activa no se veía resaltada.
- Herramientas: el título quedaba debajo de la hora del iPhone. Ahora usa el mismo encabezado que las demás pestañas.

## [1.17.0] - 2026-12-22

Requiere el backend 1.16.0.

### Agregado
- Importaciones: las que no tienen nada que revisar salen juntas en «Listas para confirmar» y se confirman de un toque. Las demás dicen qué les falta, o si parecen repetidas.
- Reglas por comercio (Herramientas → Organización): «Uber siempre va a Transporte». También se crean al confirmar un correo, con «Usar siempre esta categoría para este comercio».

## [1.16.0] - 2026-12-22

Requiere el backend 1.15.0.

### Agregado
- Inicio: «Cómo cierras el mes». Dice con cuánto terminas a este ritmo y cuánto puedes gastar al día. Al tocarla se ve el cálculo: lo que tienes hoy, lo que falta por entrar y por pagar, el ahorro y tu gasto diario.
- Metas de ahorro: Presupuesto muestra cuánto apartar este mes para cada cartera con meta, con un botón «Apartar» que deja lista la transferencia.
- Al elegir la fecha de una meta se ve al momento cuánto hay que apartar al mes.

### Corregido
- La fecha objetivo de una meta mostraba 31 de diciembre de 2026 aunque no hubiera ninguna guardada.

## [1.15.0] - 2026-12-22

Requiere el backend 1.14.0.

### Agregado
- Ahorro aparte: lo que apartas ya no cuenta como gasto ni como ingreso. En el resumen y en Lista aparece como «Ahorraste», y cada movimiento lleva la etiqueta «ahorro».
- Presupuesto: las categorías de ahorro son metas («Te faltan…», «Meta cumplida») y no entran en el total ni en el «Te pasaste».
- Categorías: interruptor «Es ahorro». Las que se llaman «Ahorro» quedan marcadas solas.
- Al registrar un gasto en una categoría de ahorro, se ofrece pasarlo como transferencia a tu cartera de ahorro para que siga contando en tu patrimonio.
- Al elegir cartera en una transacción, un recurrente o un correo importado se ve el saldo de cada una (y cuánto debes en las tarjetas).

## [1.14.0] - 2026-12-22

Requiere el backend 1.13.0.

### Agregado
- Historial: filtros por reembolso (reembolsables, no reembolsadas, reembolsadas y reembolsos recibidos), por varias carteras, categorías y etiquetas a la vez, y por características (con recibo, recurrentes, a cuotas, cargo automático, divididas, fuera de presupuesto). Al tocar una característica por segunda vez muestra las que no la tienen.
- Los filtros se pueden aplicar a todo el historial, no solo al mes, sin tener que escribir en el buscador.
- Con el panel cerrado se ve qué filtros están puestos, y cada uno se quita al tocarlo.
- El buscador también encuentra por monto.

### Cambiado
- El monto se filtra escribiendo todo o una parte («45.9» encuentra 45.90 y 145.99) en vez de con mínimo y máximo.
- Al filtrar por cartera también salen las transferencias que recibió.

### Corregido
- App instalada (PWA): el service worker llevaba varias versiones sin renovarse. Ahora cambia solo en cada versión y limpia los archivos viejos.
- App instalada (PWA): la primera apertura después de instalarse una versión podía quedar en blanco.

## [1.13.2] - 2026-12-22

### Corregido
- «Continuar con Google» en la web: al volver de Google, la ventana se quedaba mostrando la portada y no se iniciaba sesión. Ahora se cierra sola y termina el login.

## [1.13.1] - 2026-12-22

### Corregido
- Notificaciones: si no se pueden activar los avisos, ahora dice la causa (permiso bloqueado, servidor sin configurar, sin conexión o el navegador no registró el dispositivo) en vez de culpar siempre al permiso.
- Notificaciones en la web: con el permiso bloqueado, «Abrir Ajustes» daba error al tocarlo. Ahora se explica dónde activarlo en cada dispositivo.

## [1.13.0] - 2026-10-16

### Agregado
- Estado de cuenta: arriba, una sola frase con qué pagar y hasta cuándo («Paga $250 antes del 20 oct», «Vencido: paga $90 hoy», «Listo ✓ hasta el corte del 3 nov»), con una línea de tiempo del ciclo (corte → hoy → fecha límite → próximo corte).
- «Pagar todo»: el monto para quedar al día por completo (el estado + lo comprado después del corte, sin adelantar cuotas de compras a plazo), con su propio botón.
- «¿Cuánto puedes pagar?»: elige mínimo / el estado / todo o cualquier monto y ve cuánto quedaría sin pagar, los intereses estimados y si te alcanza con lo que tienes en tus cuentas de gasto.
- Carteras: cada tarjeta muestra bajo el nombre qué toca («Pagar antes del 20 oct: $250», «Vencido · pagar hoy», «Al día»).
- Inicio: la tarjeta de tarjetas de crédito dice cuánto toca pagar ahora (lo que falta de cada estado) y aparte el total usado.
- Movimientos de una tarjeta: nueva vista «Por estado» (de corte a corte, la predeterminada en tarjetas) y, en «Todo», un separador donde empieza cada estado.
- Compras a plazo en el estado de cuenta: la cuota que entra en el próximo corte y cuántas quedan, y por qué el disponible baja por el total.
- «¿Qué significa cada cosa?»: glosario corto al final del estado de cuenta.

### Cambiado
- Textos más claros: «Pago de contado» → «Te falta … de …» / «Total del estado»; «Del corte / Después del corte» → «Este estado / Va al próximo estado». En el estado de cuenta se usa tuteo.

### Corregido
- Un pago hecho después de la fecha límite ya baja lo que falta (antes el estado seguía «vencido» por el monto completo hasta el siguiente corte); si lo cubre todo, queda «Pagado tarde».
- El listado de estados de cuenta ya no corta el disponible de cada tarjeta.

## [1.12.4] - 2026-10-11

### Corregido
- iOS: la cabecera ya no se ve difuminada entre el borde del teléfono (notch / barra de estado) y el inicio de la app; ahora es un fondo liso, sin blur, y en la app instalada (PWA) llega hasta el borde del teléfono en vez de dejar una franja propia arriba.

## [1.12.3] - 2026-10-11

### Cambiado
- Plan gratis: el header de Inicio muestra el saldo de tus carteras en vez de un aviso grande para pasarse a Plus, y en Carteras el aviso es ahora una línea discreta.

## [1.12.2] - 2026-10-11

### Corregido
- Al instalar la app web (Android/Chrome) el nombre era «Budget»; ahora es «porksupuesto», igual que el título de las notificaciones push.

## [1.12.0] - 2026-10-11

### Agregado
- Inicio: gráfico de dona con los gastos por categoría del período (el mismo
  tipo de período del presupuesto, con flechas para navegar). Tocá una porción
  o una fila para resaltarla y ver su monto y porcentaje; tocala otra vez para
  abrir sus movimientos.
- Nueva transacción: la fecha dice «Hoy», «Ayer», «Mañana»… para días
  cercanos, y tiene flechas para pasar al día anterior/siguiente sin abrir el
  calendario (que sigue ahí).

## [1.11.0] - 2026-10-10

Requiere el backend 1.11.0.

### Agregado
- "¿Me alcanza?": ponés un monto (y opcionalmente la categoría) y te dice
  cómo queda el presupuesto, contando lo programado. Desde el dashboard o
  Herramientas → Análisis.
- Dashboard: aviso de cobros que se repiten (suscripciones) para marcarlos
  como recurrentes, ya con su nombre («Netflix»), y en presupuestos compartidos, quién gastó cuánto este mes.
- Metas de ahorro compartidas: quién aportó cuánto, en la cartera de ahorro.
- Avisos nuevos: corte de tarjeta cerca y resumen semanal.
- Onboarding: se cargan todas las cuentas con su saldo en un solo paso; el
  tour pasó de 8 a 5 pasos.
- Perfil: cambiar tu nombre (es el que ven los demás en un presupuesto
  compartido). Etiquetas: renombrar.
- Carteras: acceso a las carteras ocultas desde la misma pestaña.
- Presupuestos: quien no es dueño puede ir a Miembros o salir desde la lista.
- Miembros: la lista de invitaciones que todavía nadie aceptó, con
  "Reenviar correo" y "Cancelar invitación" para el dueño.
- Miembros: "Salir del presupuesto". Si no se puede (sos el único dueño o
  es tu único presupuesto), la pantalla dice por qué en vez del botón.

### Corregido
- Muchas acciones de un toque que fallaban sin decir nada (sólo vibraban,
  en la web ni eso) ahora muestran el error: quitar un miembro, subir un
  comprobante, marcar un recurrente, saldar una cuenta, entre otras. Si es
  un límite del plan, ofrecen ver los planes.
- Pantallas que quedaban cargando para siempre si fallaba la carga
  (importación por correo, reporte de soporte, dividir transacción) o que
  mostraban un formulario vacío que al guardar pisaba los datos (editar
  presupuesto, transacción, recurrente, compra a plazo).
- Aceptar una invitación ahora te lleva al presupuesto nuevo.
- Las notificaciones de cuotas, recurrentes, saldo bajo y tarjeta abren su
  pantalla en vez del dashboard; las de resumen mensual y suscripción tenían
  ícono vacío.
- Volver a invitar a alguien que se había ido o al que habían quitado
  fallaba con un error del servidor (arreglado en el backend 1.11.0).

## [1.10.1] - 2026-10-08

No requiere cambios de backend (ya permitía presupuestar un grupo sin subcategorías).

### Corregido
- «Ajustar» presupuesto: un grupo de categorías que no tiene subcategorías ahora
  se puede presupuestar directamente (antes salía de solo lectura). Los grupos
  con subcategorías siguen mostrando la suma de las suyas.

## [1.10.0] - 2026-10-08

Requiere el backend 1.10.0 (`POST /ai/statement/`).

### Agregado
- «Leer estado de cuenta» (Herramientas → Análisis, y desde «Nueva cartera»):
  sube el PDF o una foto del banco, revisa lo leído (lo dudoso sale marcado
  «revisar») y crea la cartera con banco, últimos 4, límite, día de corte y de
  pago y tasa ya llenos, junto con sus movimientos. También sirve para
  importar los movimientos a una cartera que ya existe; los que parecen
  duplicados arrancan sin marcar. El saldo inicial se calcula para que el saldo
  final coincida con el del estado de cuenta. Comparte la cuota mensual de IA
  con los recibos.

## [1.9.3] - 2026-10-07

### Corregido
- Monto de «Agregar transacción»: se quita el anillo de foco del navegador
  (en iOS se veía como dos barras azules alrededor de la cifra grande).

## [1.9.2] - 2026-10-07

### Corregido
- El monto de «Agregar transacción» seguía chico en iOS aunque se le subiera
  el tamaño al campo. Ahora la cifra que se ve es un texto grande (56 → 28 px
  según la longitud) y el campo de entrada va transparente encima, sólo para
  recibir el teclado.

## [1.9.1] - 2026-10-06

No requiere cambios de backend.

### Corregido
- El monto de «Agregar transacción» seguía chico en iOS: el tamaño calculado
  por `style` no se aplicaba. Ahora va por `className` (56 → 28 px según la
  cifra), como cuando sí se aplicaba.

## [1.9.0] - 2026-10-06

Requiere el backend 1.9.0 (`week_start_day`).

### Agregado
- Presupuesto semanal: se elige y se puede cambiar el día en que arranca la
  semana (lunes … domingo) desde «Ajustar».
- «Ojito» en los headers de Inicio y Presupuesto para ocultar la cifra grande
  (se recuerda entre sesiones).
- Colores de cartera: 16 colores bien distintos con su nombre, más
  «Personalizado» (matiz + hex).
- «Más usadas» arriba en el selector de categoría de una transacción, por
  orden de uso; los grupos también se ordenan por el uso de lo que contienen.

### Cambiado
- Monto en «Agregar transacción»: mucho más grande, se achica solo cuando la
  cifra crece, y muestra «$» en vez de «USD».
- El selector Claro/Oscuro/Sistema (y todo `Segmented`) se desliza como la
  barra inferior, sin rebote.
- Los colores de cartera ya no se desaturan casi a gris.

### Corregido
- Sesión que «no se guardaba»: un fallo pasajero al refrescar el token (sin
  red, timeout, 5xx) cerraba la sesión; ahora sólo se cierra si el servidor
  rechaza el token. El arranque reintenta ante 5xx/arranque en frío y no se
  queda cargando si el Keychain no responde; en iOS los tokens se leen
  también con el teléfono bloqueado tras el primer desbloqueo.

## [1.8.1] - 2026-10-03

No requiere cambios de backend.

### Agregado
- Acceso directo a «Compras a plazo» arriba de Herramientas y desde «Agregar
  transacción» (gasto): ya no hay que entrar a Organización.
- Selector de presupuesto: «Renombrar o administrar» abre la pantalla de
  Presupuestos.

### Cambiado
- Cerrar sesión desde la cabecera pide confirmación.
- Cartera: «Cuenta bancaria» pasa a «Cuenta / débito» (con nota de que la
  débito usa el saldo de la cuenta); «Cartera padre» pasa a «Dentro de otra
  cartera», con explicación; los selectores de banco aclaran de qué catálogo
  salen y «Sin especificar» pasa a nombres más claros.
- Tarjetas de crédito ya no piden «fecha de vencimiento» (ya está el día de
  pago mensual); en préstamos se llama «Fecha final de la deuda».

## [1.8.0] - 2026-10-02

Requiere el backend 1.8.0 (campos y endpoints nuevos de provisión acumulada).

### Agregado
- Provisión acumulada apagable: interruptor global en «Ajustar» presupuesto
  (solo dueño) y, por categoría, en su ficha. Botones para poner en cero lo
  acumulado, de una categoría o de todo el presupuesto (con confirmación).
- Presupuesto: etiqueta «Te pasaste» / «Disponible» en la cabecera y en cada
  grupo, con ícono, para que el estado no dependa sólo del color.

### Corregido
- El restante de un grupo o del total, ya pasado, se pintaba en verde: ahora
  el color es explícito (rojo si te pasaste, verde si queda margen).
- «Ver resumen» del resumen mensual abría el mes nuevo, vacío: ahora abre la
  lista del mes del que habla («Ver movimientos del mes»).

## [1.7.1] - 2026-09-23

### Corregido
- Las fuentes (Archivo, Archivo Black, JetBrains Mono) no cargaban en
  producción desde la mudanza a Cloudflare Pages: Expo las exporta a
  `assets/node_modules/`, y Pages no sube nada dentro de una carpeta
  `node_modules`. El navegador recibía el `index.html` del rewrite SPA en vez
  de la fuente. Ahora el build las mueve a `assets/vendor/`. Afectaba a
  cualquier navegador; la PWA lo disimulaba con fuentes viejas en caché,
  hasta que el cambio de caché de la 1.7.0 las borró.
- El service worker ya no guarda como asset una respuesta HTML (lo que
  devuelve el rewrite SPA para un archivo que no existe).
- La app espera a que las fuentes estén descargadas antes de mostrarse en
  Safari/iOS, donde `expo-font` no lo hace, y en web cada fuente tiene un
  respaldo del sistema en vez de caer en Times.

## [1.7.0] - 2026-09-22

Antes de este archivo no hubo changelog formal. Esta primera entrada
consolida lo más reciente como punto de partida.

### Agregado
- Dictado por voz para cargar transacciones (`VoiceInputButton`): graba,
  manda el audio a `/ai/voice/` y prellena el formulario igual que el texto
  libre. No aparece en navegadores de escritorio que sólo saben grabar
  `audio/webm` (Chrome/Firefox), que el backend no acepta.
- Chat de finanzas: preguntas en lenguaje natural sobre los reportes ya
  calculados (nunca inventa datos ni accede directo a la base).
- Analítica de producto sin cookies (Umami Cloud) para entender uso agregado
  sin trackear a nadie individualmente.

### Corregido
- Fuente serif en el navegador (no en la PWA instalada): faltaba un
  fallback sans-serif mientras la fuente custom termina de cargar en
  Safari/iOS/Edge.
- Registrar a mano desde "Programado" una ocurrencia de un gasto recurrente
  un día antes de que corriera el proceso automático la duplicaba al día
  siguiente.

## [1.6.0] y anteriores

Sin changelog formal. Ver el historial de git.
