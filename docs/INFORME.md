# Informe técnico: Sistema de marcación

Fecha: noviembre 2026. Estado: MVP funcional para correr en local.

## 1. Arquitectura

Es una aplicación **monolítica** en Next.js 15. Un solo proyecto contiene la interfaz y el backend. Se conecta a una base de datos PostgreSQL.

```
 Celular / PC (navegador)
        │  HTTPS
        ▼
 ┌─────────────────────────────────────────────┐
 │ Next.js 15 (un solo proceso Node.js)        │
 │  ├─ Páginas (React, Tailwind, responsive)   │
 │  ├─ Server Actions y rutas /api (backend)   │
 │  ├─ src/server  → sesión, permisos, datos   │
 │  └─ src/domain  → reglas de cálculo (puras) │
 └──────────────────┬──────────────────────────┘
                    │ Prisma (SQL)
                    ▼
            PostgreSQL 16
```

| Capa | Tecnología | Carpeta |
|---|---|---|
| Interfaz | React 19, Tailwind CSS 4 | `src/app`, `src/components` |
| Backend | Server Actions y rutas de Next.js | `src/app/actions`, `src/server` |
| Reglas de negocio | TypeScript puro, sin base de datos | `src/domain` |
| Datos | Prisma 6 y PostgreSQL 16 | `prisma/` |
| Sesión | Cookie JWT httpOnly (jose), contraseñas con bcrypt | `src/server/session.ts` |
| Pruebas | Vitest (cálculo e integración) | `src/domain`, `tests/` |

**Multiempresa:** todas las tablas de negocio tienen `companyId`. El servidor lo toma de la sesión, nunca del navegador. Hoy el aislamiento está en el código y lo cubre una prueba de integración. Antes de salir a producción se debe agregar Row Level Security en PostgreSQL.

**Roles:** `SUPERADMIN` (tú), `ADMIN` (dueño de cada empresa) y `WORKER` (trabajador). Cada ruta verifica el rol en el servidor.

## 2. ¿Dónde está alojado el backend?

**Hoy, en tu computadora.** No hay ningún servidor en internet y no se usó AWS ni otro servicio en la nube.

- La aplicación (interfaz y backend juntos) corre con `npm run dev` y escucha en `http://localhost:3000`.
- La base de datos corre en un contenedor Docker en tu misma PC, en el puerto `5433`.
- Los datos viven en un volumen de Docker local. Cada persona que instale el proyecto tiene **su propia base de datos vacía**. Los datos no se comparten entre computadoras.

**Para producción** (más adelante): la app en Vercel (o un servidor propio) y la base de datos en Neon, Supabase o Amazon RDS. No hay que cambiar el código, solo `DATABASE_URL` y `SESSION_SECRET`.

## 3. Cobro de suscripción por Yape (manual)

No hay pasarela de pago. El flujo es manual y ya está soportado:

1. El cliente te paga por Yape.
2. Entras a `/superadmin` con tu cuenta de super admin.
3. Abres la empresa y eliges **Estado** (Activa), **Plan** (Inicial, Crecimiento o Pro) y **Pagado hasta** (por ejemplo, un mes después).
4. Guardas. La empresa queda habilitada.

Reglas que aplica el sistema solo:

- Cuenta nueva: **prueba de 14 días**. Al vencer, la empresa queda en solo lectura.
- Estado **Activa** con fecha "Pagado hasta" vencida: tiene **7 días de gracia** y luego pasa a solo lectura automáticamente. No tienes que desactivarla a mano.
- **Solo lectura:** el admin puede ver datos y reportes, pero no editar. Los trabajadores todavía pueden marcar, para no perder asistencia.
- Estado **Cancelada:** la empresa queda bloqueada y los trabajadores no pueden marcar.

Planes precargados (puedes cambiarlos en `prisma/seed.ts`): Inicial hasta 10 trabajadores por S/ 49, Crecimiento hasta 30 por S/ 99 y Pro hasta 100 por S/ 199. Son precios de ejemplo. El sistema solo usa el límite de trabajadores. El precio no se cobra, es informativo.

## 4. Qué necesita tu compañero para instalarlo

Sistema operativo: Windows 10/11, macOS o Linux.

| Programa | Versión | Para qué | Dónde |
|---|---|---|---|
| Git | cualquiera reciente | Descargar el proyecto | https://git-scm.com |
| Node.js | 20 o superior (LTS) | Ejecutar la app | https://nodejs.org |
| Docker Desktop | reciente | Base de datos PostgreSQL | https://www.docker.com/products/docker-desktop |

En Windows, Docker Desktop necesita la virtualización activada (WSL 2). El instalador lo guía. Hay que **abrir Docker Desktop** y esperar a que diga "Engine running" antes de seguir.

Puertos libres: **3000** (app) y **5433** (base de datos).

No necesita cuenta de AWS ni de ningún otro servicio.

### Pasos

```
git clone https://github.com/Skymigu0710/sistema-de-marcacion.git
cd sistema-de-marcacion
npm install
npm run setup
npm run dev
```

Luego abre http://localhost:3000.

`npm run setup` hace todo esto automáticamente:
1. Crea el archivo `.env` con un `SESSION_SECRET` aleatorio. No pisa uno existente.
2. Levanta PostgreSQL en Docker y espera a que esté listo.
3. Genera el cliente de Prisma.
4. Crea las tablas (`prisma migrate deploy`).
5. Carga los planes.

### Crear el super admin en su PC

Su base de datos está vacía, así que debe crear su propio super admin con una clave de al menos 12 caracteres.

PowerShell:
```
$env:SUPERADMIN_EMAIL="correo@ejemplo.com"; $env:SUPERADMIN_PASSWORD="clave-de-12-o-mas"; npm run db:seed
```
macOS/Linux:
```
SUPERADMIN_EMAIL=correo@ejemplo.com SUPERADMIN_PASSWORD=clave-de-12-o-mas npm run db:seed
```

### Probar el flujo completo
1. `/registro`: crea una empresa de prueba (queda como admin).
2. `Trabajadores`: crea un trabajador con correo, contraseña temporal, sueldo y turno.
3. Abre otra ventana en modo incógnito, entra como ese trabajador y marca entrada.
4. Para probar desde el celular en la misma red Wi-Fi: `npm run dev -- -H 0.0.0.0` y abre `http://IP-DE-LA-PC:3000`.

### Comprobar que todo funciona
```
npm test          # reglas de cálculo, no necesita base de datos
npm run test:int  # flujo real contra la base de datos
```

## 5. Docker: cómo se levanta

El archivo `docker-compose.yml` define **un solo servicio**: PostgreSQL 16.

| Dato | Valor |
|---|---|
| Imagen | `postgres:16` |
| Base, usuario y contraseña | `marcacion` / `marcacion` / `marcacion` (solo para desarrollo local) |
| Puerto | `5433` de tu PC hacia el `5432` del contenedor |
| Datos | Volumen `dbdata`. Sobrevive a reinicios |
| Salud | `pg_isready`. `npm run setup` espera a que esté "Healthy" |

La aplicación Next.js **no corre en Docker**. Corre directamente con Node.js y se conecta a `localhost:5433`.

Comandos útiles:

| Acción | Comando |
|---|---|
| Levantar la base | `npm run db:up` |
| Ver estado | `docker compose ps` |
| Ver registros | `docker compose logs db` |
| Detener (conserva datos) | `docker compose stop` |
| Borrar todo, incluidos los datos | `docker compose down -v` |

## 6. Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| "Docker no está corriendo" | Abre Docker Desktop y espera a que inicie. |
| `port is already allocated` | Otro programa usa el puerto 5433. Cambia `5433` en `docker-compose.yml` y en `DATABASE_URL` del `.env`. |
| `EPERM ... query_engine` al generar Prisma | Hay un `node` usando el motor. Cierra `npm run dev` y repite. |
| `SESSION_SECRET debe tener al menos 32 caracteres` | Falta el `.env`. Ejecuta `npm run setup`. |
| Las tablas no existen | Ejecuta `npx prisma migrate deploy`. |
| Un correo "ya está registrado" | Los correos son únicos en todo el sistema, aunque sean de distinta empresa. |

## 7. Limitaciones conocidas

- No hay recuperación de contraseña por correo. El admin restablece la del trabajador. Para la del admin, el super admin debe cambiarla directamente en la base de datos.
- Falta Row Level Security en PostgreSQL.
- El límite de intentos de login es en memoria. Solo sirve con una instancia.
- No hay cierre de periodos, feriados ni ausencias sin marcar.
- No hay política de privacidad ni términos de uso. Son necesarios antes de abrir a clientes (Ley de Protección de Datos Personales de Perú).
- Los precios de los planes son de ejemplo.

## 8. Siguientes pasos recomendados

1. Subir a GitHub y que tu compañero lo instale y pruebe.
2. Desplegar una versión de prueba (Vercel y Neon) con un dominio.
3. Agregar Row Level Security y recuperación de contraseña por correo.
4. Probar con una empresa piloto, con cobro por Yape.
5. Automatizar el cobro con una pasarela cuando haya volumen.

