# Diagrama de clases — modelo de base de datos

Fuente: [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma)

## Vista general

```mermaid
classDiagram
  direction TB

  class User {
    +String id
    +String email
    +String name
    +UserRole role
    +Boolean active
  }

  class Warehouse {
    +String id
    +String code
    +String name
    +Int sortOrder
  }

  class ZoneLevel {
    +String id
    +String code
    +String name
    +Int mapWidth
    +Int mapHeight
  }

  class Aisle {
    +String id
    +String code
    +AisleOrientation orientation
    +Float mapX
    +Float mapY
    +Float mapW
    +Float mapH
  }

  class StorageUnit {
    +String id
    +String code
    +StorageUnitType unitType
    +Float mapX
    +Float mapY
    +Float mapW
    +Float mapH
  }

  class LocationShelf {
    +String id
    +String code
    +String fullCode
    +Int warehouseSort
    +Int zoneSort
    +Int aisleSort
    +Int unitSort
    +Int shelfSort
  }

  class Line {
    +String id
    +String name
    +Boolean active
  }

  class Supply {
    +String id
    +String sku
    +String name
    +String unit
    +Boolean isVariable
    +String defaultLot
  }

  class BomItem {
    +String id
    +Decimal baseQuantity
  }

  class LocationInventory {
    +String id
    +String lotNumber
    +Decimal quantity
  }

  class InventoryTransaction {
    +String id
    +InventoryTxType type
    +Decimal quantity
    +String lotNumber
  }

  class Order {
    +String id
    +OrderStatus status
    +Boolean isPartial
    +DateTime startedArmadoAt
  }

  class OrderItem {
    +String id
    +Decimal requestedQuantity
    +Decimal deliveredQuantity
    +Decimal depotReviewQuantity
    +Decimal finalLineControlQuantity
    +QualityStatus qualityStatus
  }

  class OrderItemAllocation {
    +String id
    +Decimal quantity
  }

  class OrderItemRoll {
    +String id
    +Int rollIndex
    +Decimal requestedVal
    +Decimal armadoVal
    +Decimal depotReviewVal
    +Decimal lineControlVal
  }

  %% Ubicaciones (5 niveles)
  Warehouse "1" --> "*" ZoneLevel : zoneLevels
  ZoneLevel "1" --> "*" Aisle : aisles
  Aisle "1" --> "*" StorageUnit : storageUnits
  StorageUnit "1" --> "*" LocationShelf : shelves

  %% Maestro
  Line "1" --> "*" BomItem : bomItems
  Supply "1" --> "*" BomItem : bomItems
  Supply "0..1" --> "0..1" LocationShelf : defaultLocationShelf
  Supply "0..1" --> "0..1" Warehouse : defaultWarehouse
  Supply "0..1" --> "0..1" ZoneLevel : defaultZoneLevel
  Supply "0..1" --> "0..1" Aisle : defaultAisle
  Supply "0..1" --> "0..1" StorageUnit : defaultStorageUnit

  %% Stock
  Supply "1" --> "*" LocationInventory : inventories
  LocationShelf "1" --> "*" LocationInventory : inventories

  %% Pedidos
  User "1" --> "*" Order : orders
  Line "1" --> "*" Order : orders
  Order "1" --> "*" OrderItem : items
  Supply "1" --> "*" OrderItem : orderItems
  OrderItem "0..1" --> "0..1" LocationShelf : pickLocationShelf
  OrderItem "1" --> "*" OrderItemAllocation : allocations
  OrderItem "1" --> "*" OrderItemRoll : rolls
  LocationShelf "1" --> "*" OrderItemAllocation : allocations

  %% Movimientos
  User "1" --> "*" InventoryTransaction : inventoryTransactions
  Supply "1" --> "*" InventoryTransaction : inventoryTransactions
  Order "0..1" --> "*" InventoryTransaction : inventoryTransactions
  LocationShelf "0..1" --> "*" InventoryTransaction : from
  LocationShelf "0..1" --> "*" InventoryTransaction : to
```

## Dominios

| Dominio | Entidades |
|---------|-----------|
| Auth | `User` |
| Ubicaciones | `Warehouse` → `ZoneLevel` → `Aisle` → `StorageUnit` → `LocationShelf` |
| Maestro | `Line`, `Supply`, `BomItem` |
| Stock | `LocationInventory`, `InventoryTransaction` |
| Pedidos | `Order`, `OrderItem`, `OrderItemAllocation`, `OrderItemRoll` |

## Enums

- `UserRole`: ARMADOR, VALIDADOR, EXPORTADOR, ADMIN
- `OrderStatus`: CREADO → EN_ARMADO → REVISION_DEPOSITO → CONTROL_LINEA → EXPORTADO_TRILAY | CANCELADO
- `QualityStatus`: OK, NO_OK
- `InventoryTxType`: RECEIPT, DISPATCH_LINEA, TRANSFER, ADJUSTMENT
- `StorageUnitType`: RACK, CANTILEVER, OTHER
- `AisleOrientation`: VERTICAL, HORIZONTAL

## Unicidades clave

- `LocationShelf.fullCode` único (código escaneable)
- `LocationInventory` único por `(supplyId, locationShelfId, lotNumber)`
- `OrderItemAllocation` único por `(orderItemId, locationShelfId)`
- `BomItem` único por `(lineId, supplyId)`
