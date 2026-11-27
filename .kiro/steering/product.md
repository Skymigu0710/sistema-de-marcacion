# Producto: Sistema de marcación SaaS para pequeñas y medianas empresas

## Visión
Aplicación web por suscripción mensual donde cada empresa (cliente) tiene su propia cuenta aislada, registra la asistencia de sus trabajadores y obtiene el cálculo automático de tardanzas, descuentos y horas extras. Debe ser simple: un dueño de negocio sin conocimientos técnicos la configura en minutos.

## Usuarios y roles
- **Super admin (nosotros)**: gestiona empresas, planes y suscripciones. Solo accede al panel interno.
- **Admin de empresa**: configura horarios, sueldos, aprueba horas extras, ve reportes.
- **Trabajador**: solo marca entrada/salida y ve su propio historial.

## Multi-tenant
- Cada empresa es un tenant. Todo dato de negocio lleva `company_id`.
- Ninguna consulta puede cruzar empresas. Se aplica en la base de datos (Row Level Security) y no solo en el código.
- Cada empresa define su propia configuración: zona horaria, moneda, tolerancia, días laborables, reglas de descuento y de horas extras.

## Suscripción
- Cobro mensual por empresa, con planes por rango de número de trabajadores.
- Periodo de prueba gratuito. Estados: `trial`, `active`, `past_due`, `canceled`.
- Si está `past_due` por más de un periodo de gracia, la empresa pasa a solo lectura (los trabajadores aún pueden marcar; no se pierde asistencia).
- Mercado inicial: Perú, moneda soles (PEN).
- **Cobro por ahora: manual con Yape.** El cliente paga por Yape, el super admin confirma el pago y habilita o suspende la cuenta desde `/superadmin` (estado, plan y fecha "pagado hasta"). La pasarela automática (Culqi, Izipay o Mercado Pago) queda para más adelante, detrás de una interfaz `PaymentProvider`.

## Reglas de marcación
1. Tipos de evento: entrada, salida.
2. **No se puede marcar entrada antes de la ventana permitida**. La ventana abre `N` minutos antes del inicio del turno (configurable por empresa, por defecto 0 o pocos minutos).
3. **Excepción**: el admin puede asignar un permiso de marcación anticipada para un trabajador en un día concreto (`early_clock_permission`). Con ese permiso se permite marcar antes del horario.
4. La hora de marcación siempre la pone el **servidor**. Nunca se confía en la hora del dispositivo.
5. Una entrada abierta debe cerrarse con una salida antes de registrar otra entrada.
6. Las correcciones manuales las hace solo el admin y quedan en un registro de auditoría (quién, cuándo, valor anterior, motivo).

## Tipos de turno
Cada trabajador tiene un turno asignado. Tipos:
- **Fijo**: días de la semana, hora de inicio y fin (por ejemplo 8 horas o 12 horas). Aplican ventana de marcación, tolerancia, tardanza y salida anticipada.
- **Part-time**: igual que fijo, con menos horas diarias.
- **Flexible (sin horario fijo)**: no tiene hora de inicio ni de fin. Tiene una meta de horas por día. Puede marcar a cualquier hora. No genera tardanza. Si la empresa lo activa, las horas faltantes respecto a la meta se descuentan, y las horas sobre la meta son horas extras.
- Los turnos pueden cruzar la medianoche (turnos nocturnos de 12 horas).

## Reglas de cálculo
- **Tardanza**: minutos de la entrada real que superan el inicio del turno más la tolerancia configurada.
- **Salida anticipada**: minutos de salida antes del fin del turno.
- **Horas extras**: minutos trabajados fuera del turno o sobre la meta. Pueden originarse de dos formas: (a) el sistema las detecta y el admin las aprueba o rechaza, (b) el admin las asigna directamente a un trabajador. Multiplicador configurable (por ejemplo 1.25 o 1.5).
- **Base de días del mes** (configurable por empresa, por defecto 30):
  - `FIXED_30`: se divide entre 30 siempre.
  - `CALENDAR`: se divide entre los días reales del mes (28, 29, 30 o 31).
  - `WORKING_DAYS`: se divide entre los días laborables del turno en ese mes.
- **Valor por minuto** = sueldo mensual / (días base del mes × horas diarias del turno × 60). Para turnos flexibles, las horas diarias son la meta diaria.
- **Descuento** = (minutos de tardanza + minutos de salida anticipada) × valor por minuto. La empresa puede activar o desactivar cada concepto.
- **Pago de horas extras** = minutos aprobados × valor por minuto × multiplicador.
- Hoy el reporte se calcula en vivo por mes. El cierre inmutable de periodos queda pendiente.
- Usar enteros (minutos y céntimos) y nunca `float` para dinero.
## Alcance del MVP
Incluye: registro de empresa, trabajadores, turnos, marcación, permisos de marcación anticipada, aprobación y asignación de horas extras, correcciones manuales con auditoría, reporte mensual con descuentos y exportación a CSV, suscripción mensual con estados y panel de super admin.
Pendiente (después del MVP inicial): cobro automático con pasarela (hoy se cobra por Yape y el super admin cambia el estado a mano), cierre inmutable de periodos, ausencias sin marcación, feriados, recuperación de contraseña por correo.

No incluye por ahora: biometría, geolocalización, app móvil nativa, planillas con impuestos y seguridad social, integraciones contables.

## Principios de diseño
- Simplicidad primero: pocas pantallas, textos en español claro, usable desde el celular.
- El trabajador ve un solo botón grande: "Marcar entrada" o "Marcar salida".
- No añadir funciones fuera del alcance del MVP sin confirmarlo.




