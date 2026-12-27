# WMS — Depósito

Sistema de gestión de almacenes (WMS) genérico, con prioridad en la **localización rápida y exacta** de insumos (SKU / nombre / código de proveedor) sobre una jerarquía física de 5 niveles.

## Stack

| Capa | Tecnología |
|------|------------|
| Monorepo | pnpm workspaces + Turborepo |
| API | NestJS + Prisma + PostgreSQL (Neon) |
| Web | React + Vite + TypeScript |
| Shared | `@wms/shared` (enums + DTOs) |

## Estructura

```text
apps/api          NestJS REST API (/api)
apps/web          React UI
packages/shared   Enums y contratos compartidos
```

## Jerarquía de ubicación

`Almacén → Piso → Pasillo → Rack/Cantilever → Nivel`

Código escaneable: `A1-P1-P3-R8-N2` (`LocationShelf.fullCode`).

Convención: cada nivel empieza con **letra(s)** y opcionalmente número (`A1`, `P1`/`EP`, `P3`, `R1`/`C1`, `N2`).

## Requisitos

- Node.js 20+
- [pnpm](https://pnpm.io/) 9+
- PostgreSQL 14+ (o Neon)

## Setup

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # ajustar DATABASE_URL
pnpm db:generate
pnpm --filter @wms/api exec prisma db push
pnpm --filter @wms/api prisma:seed
pnpm dev
```

- Web: http://localhost:5173  
- API: http://localhost:3001/api  

El seed refresca insumos/pedidos. **Por defecto conserva el layout del mapa** (posiciones y racks custom). Para reconstruir el layout demo desde cero: `SEED_RESET_LAYOUT=1 pnpm db:seed`. Ver [docs/DEMO_CHECKLIST.md](docs/DEMO_CHECKLIST.md).

## Roles (RBAC stub)

| Rol | Alcance |
|-----|---------|
| `ARMADOR` | Pedidos, armado, ruta de picking |
| `VALIDADOR` | Revisión depósito, control línea |
| `EXPORTADOR` | (reservado; export Trilay fuera del menú) |
| `ADMIN` | Todo |

El rol activo se envía en el header `x-user-role` (stub de demo).
