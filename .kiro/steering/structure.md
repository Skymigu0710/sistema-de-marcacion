# Estructura del proyecto

```
src/
  app/                  Rutas de Next.js
    (marketing)/        Página pública y precios
    (auth)/             Login y registro de empresa
    admin/              Panel del admin de empresa (trabajadores, turnos, permisos, horas extras, reportes)
    worker/             Pantalla de marcación del trabajador
    superadmin/         Panel interno (empresas, planes, suscripciones)
    api/                Endpoints y webhooks de pago
  domain/               Lógica pura de negocio (marcación, tardanzas, descuentos, horas extras) con sus pruebas
  server/               Acceso a datos, servicios, autorización, tenant context
  billing/              Interfaz PaymentProvider y adaptadores
  components/           Componentes de UI reutilizables
  lib/                  Utilidades (fechas con zona horaria, formato de moneda)
prisma/ (o drizzle/)    Esquema y migraciones
tests/                  Pruebas end to end
.kiro/steering/         Guías del proyecto
```

## Reglas de organización
- `domain` no importa nada de `server`, `app` ni de la base de datos.
- Toda consulta a la base de datos pasa por `server`, que exige el contexto del tenant.
- Las rutas de `admin`, `worker` y `superadmin` verifican el rol en el servidor, no solo ocultan botones.
