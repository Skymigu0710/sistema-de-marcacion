# Sistema de marcación

Aplicación web multiempresa por suscripción mensual para controlar asistencia, tardanzas, descuentos y horas extras. Pensada para pequeñas y medianas empresas, con diseño para celular.

## Primer uso

Requisitos: Git, Node.js 20+ y Docker Desktop (abierto). Detalle completo en [docs/INFORME.md](docs/INFORME.md).

```
npm install
npm run setup   # crea .env, levanta PostgreSQL en Docker, migra y carga planes
npm run dev     # http://localhost:3000
```

Para crear tu super admin (clave de 12 o más caracteres):
`SUPERADMIN_EMAIL=tu@correo.com SUPERADMIN_PASSWORD=... npm run db:seed`



## Pruebas

- `npm test`: lógica de cálculo (sin base de datos).
- `npm run test:int`: flujo de marcación y reporte contra la base de datos real.

## Cómo se usa

1. La empresa se registra en `/registro` (14 días de prueba) y recibe cuatro turnos de ejemplo (8 h, 12 h, part-time y flexible).
2. El admin crea trabajadores (correo, contraseña temporal, sueldo, turno).
3. El trabajador entra desde su celular y usa un solo botón para marcar entrada o salida.
4. El admin revisa horas extras, asigna permisos de marcación anticipada, corrige marcaciones y descarga el reporte mensual (CSV).
5. El super admin (`/superadmin`) activa o suspende suscripciones.

