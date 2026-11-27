# Stack técnico y convenciones

## Stack (propuesto, ajustable antes de empezar)
- **Aplicación web**: Next.js 15 (App Router) con TypeScript 5.9 estricto (no usar TypeScript 7 todavía: rompe la resolución de alias en Next 15), desplegable en Vercel.
- **Base de datos**: PostgreSQL (Supabase o Neon) con Row Level Security por `company_id`.
- **ORM/migraciones**: Prisma 6, con migraciones versionadas.
- **Autenticación**: Sesión propia con cookie JWT httpOnly (jose) y contraseñas con bcryptjs. Sesiones seguras, contraseñas con hash (argon2/bcrypt), límite de intentos.
- **Pagos**: Stripe u otra pasarela local, detrás de la interfaz `PaymentProvider`. Webhooks verificados con firma.
- **UI**: Tailwind CSS. Diseño mobile-first obligatorio: toda pantalla debe usarse bien en celular (botones de al menos 44 px, sin scroll horizontal, tablas que se convierten en tarjetas).
- **Validación**: Zod en todo input que llega al servidor.
- **Pruebas**: Vitest para lógica de cálculo, Playwright para flujos clave.

## Reglas obligatorias
- **Aislamiento de tenants**: toda tabla de negocio tiene `company_id`, y toda consulta lo filtra usando el `company_id` de la sesión del servidor, nunca del cliente. Estado actual: el aislamiento está solo en el código. Antes de producción se debe agregar Row Level Security en PostgreSQL con un rol de aplicación que no sea superusuario.
- **Tiempo**: guardar en UTC (`timestamptz`). Convertir con la zona horaria de la empresa solo para mostrar y para decidir a qué día pertenece una marcación.
- **Dinero**: enteros en la unidad mínima (centavos) y código de moneda por empresa. Sin `float`.
- **Lógica de cálculo** (tardanza, descuento, horas extras, ventana de marcación) en funciones puras en `src/domain`, sin acceso a la base de datos, con pruebas unitarias que cubran bordes (cruce de medianoche, tolerancia, DST, turnos nocturnos).
- **Marcación**: endpoint del servidor que valida ventana, estado de la suscripción y entrada abierta dentro de una transacción. Idempotente ante doble clic.
- **Auditoría**: toda edición manual de marcaciones y cambios de sueldo se registra en `audit_log`.
- **Seguridad**: secretos solo en variables de entorno, nunca en el repositorio. Consultas parametrizadas. Rate limiting en login y marcación. Cabeceras de seguridad y CSRF activos.
- **Privacidad**: guardar solo los datos necesarios del trabajador. Permitir exportar y eliminar los datos de una empresa.

## Modelo de datos (resumen)
`companies`, `subscriptions`, `plans`, `users` (rol: admin | worker), `employees` (sueldo, turno), `shifts` (días, inicio, fin, tolerancia), `time_entries` (tipo, instante UTC, origen), `early_clock_permissions` (empleado, fecha, creado por), `overtime_requests` (minutos, estado), `payroll_periods`, `payroll_lines`, `audit_log`.

## Convenciones
- Código y nombres de identificadores en inglés. Textos de interfaz y mensajes al usuario en español.
- Commits pequeños y descriptivos. Migraciones nunca se editan después de aplicadas.
- No agregar dependencias sin justificarlas.


