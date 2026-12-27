# Checklist demo cliente WMS

Usar el día de la demo. Marcar cada ítem tras el ensayo.

## Antes de proyectar

- [x] `pnpm --filter @wms/api prisma:seed` en el entorno de demo
- [ ] API + Web corriendo (`pnpm dev`)
- [x] Ensayo del guion **2 veces** sin errores rojos (`node scripts/demo-smoke.mjs`)
- [x] Importación oculta del menú (no ensayada)

## Guion (15–20 min)

### 1. Gerencia — búsqueda (3 min)

- [ ] Buscar `TRI-FILM-120` o `Film` → ubicación `A1-P1-…`
- [ ] Buscar por proveedor `PROV-FILM`
- [ ] Mostrar que el film aparece en **dos racks** (stock multi-ubicación)

### 2. Operación — armado (8 min)

- [ ] Rol `ARMADOR`
- [ ] Crear pedido línea **Línea 120** (multiplicador 1)
- [ ] Estado EN_ARMADO + mapa (azul stock / verde picking)
- [ ] En film: cambiar o partir ubicación entre los dos racks
- [ ] Guardar / Avanzar → REVISION_DEPOSITO

### 3. Validación (4 min)

- [ ] Rol `VALIDADOR`
- [ ] Completar revisión depósito → Avanzar a CONTROL_LINEA
- [ ] Verificar en Búsqueda/Insumos que el **stock bajó** en la ubicación elegida
- [ ] Completar control línea

### 4. Cierre (3 min)

- [ ] Pedidos → filtro **Hoy** encuentra el pedido
- [ ] Filtro por estado / texto (línea o SKU) funciona

## Go / no-go

| Área | OK |
|------|----|
| Búsqueda SKU/nombre/proveedor | [x] smoke |
| Códigos `A1-P1-…` sin `ALM01` viejos | [x] seed |
| Mapa P1 con pasillos + racks/cantilever | [ ] verificar en UI |
| Pedido etapas hasta CONTROL | [x] smoke |
| Multi-rack picking | [x] smoke |
| Mapa pedido EN_ARMADO | [x] smoke (2 pisos) |
| Stock descontado | [x] smoke |
| Filtro pedidos mismo día | [x] smoke |

> Re-marcar a mano el día de la demo en el entorno proyectado. Tras el smoke se reseedó stock limpio.

## No mostrar

- Pantalla Importación (oculta del menú)
- Pantalla Export Trilay (oculta; integración pendiente)
- Login (aclarar: selector de rol stub, 10 s)
- IDs largos como protagonista

## Datos demo tras seed

| Qué | Valor |
|-----|--------|
| Almacén | `A1` |
| Pisos | `P1`, `P2` |
| Línea | Línea 120 |
| SKUs | 17 insumos demo (film multi-rack + tintas, adhesivos, etc.) |
| Film primary | `A1-P1-P3-R8-N2` |
| Film alt | `A1-P1-P1-R2-N1` |
| Cantilever | `A1-P2-P5-C1-N3` |
