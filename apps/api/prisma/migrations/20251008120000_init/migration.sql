-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ARMADOR', 'VALIDADOR', 'EXPORTADOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('CREADO', 'EN_ARMADO', 'REVISION_DEPOSITO', 'CONTROL_LINEA', 'EXPORTADO_TRILAY', 'CANCELADO');

-- CreateEnum
CREATE TYPE "QualityStatus" AS ENUM ('OK', 'NO_OK');

-- CreateEnum
CREATE TYPE "InventoryTxType" AS ENUM ('RECEIPT', 'DISPATCH_LINEA', 'TRANSFER', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "StorageUnitType" AS ENUM ('RACK', 'CANTILEVER', 'OTHER');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'ARMADOR',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zone_levels" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "zone_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aisles" (
    "id" TEXT NOT NULL,
    "zoneLevelId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "aisles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "storage_units" (
    "id" TEXT NOT NULL,
    "aisleId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unitType" "StorageUnitType" NOT NULL DEFAULT 'RACK',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "storage_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_shelves" (
    "id" TEXT NOT NULL,
    "storageUnitId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fullCode" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "warehouseSort" INTEGER NOT NULL DEFAULT 0,
    "zoneSort" INTEGER NOT NULL DEFAULT 0,
    "aisleSort" INTEGER NOT NULL DEFAULT 0,
    "unitSort" INTEGER NOT NULL DEFAULT 0,
    "shelfSort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "location_shelves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lines" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplies" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "supplierCode" TEXT,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "description" TEXT,
    "isVariable" BOOLEAN NOT NULL DEFAULT false,
    "defaultLot" TEXT,
    "trilayUnit" TEXT,
    "trilayConversionFactor" DECIMAL(18,6) NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "defaultWarehouseId" TEXT,
    "defaultZoneLevelId" TEXT,
    "defaultAisleId" TEXT,
    "defaultStorageUnitId" TEXT,
    "defaultLocationShelfId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_items" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "supplyId" TEXT NOT NULL,
    "baseQuantity" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "bom_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_inventories" (
    "id" TEXT NOT NULL,
    "supplyId" TEXT NOT NULL,
    "locationShelfId" TEXT NOT NULL,
    "lotNumber" TEXT NOT NULL DEFAULT '',
    "quantity" DECIMAL(18,6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "location_inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_transactions" (
    "id" TEXT NOT NULL,
    "type" "InventoryTxType" NOT NULL,
    "supplyId" TEXT NOT NULL,
    "fromLocationShelfId" TEXT,
    "toLocationShelfId" TEXT,
    "quantity" DECIMAL(18,6) NOT NULL,
    "lotNumber" TEXT,
    "orderId" TEXT,
    "userId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "startedArmadoAt" TIMESTAMP(3),
    "status" "OrderStatus" NOT NULL DEFAULT 'CREADO',
    "isPartial" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "supplyId" TEXT NOT NULL,
    "requestedQuantity" DECIMAL(18,6) NOT NULL,
    "deliveredQuantity" DECIMAL(18,6),
    "depotReviewQuantity" DECIMAL(18,6),
    "finalLineControlQuantity" DECIMAL(18,6),
    "qualityStatus" "QualityStatus",
    "observations" TEXT,
    "pickLocationShelfId" TEXT,
    "pickWarehouseSort" INTEGER NOT NULL DEFAULT 0,
    "pickZoneSort" INTEGER NOT NULL DEFAULT 0,
    "pickAisleSort" INTEGER NOT NULL DEFAULT 0,
    "pickUnitSort" INTEGER NOT NULL DEFAULT 0,
    "pickShelfSort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_item_rolls" (
    "id" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "rollIndex" INTEGER NOT NULL,
    "requestedVal" DECIMAL(18,6) NOT NULL,
    "armadoVal" DECIMAL(18,6),
    "depotReviewVal" DECIMAL(18,6),
    "lineControlVal" DECIMAL(18,6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_item_rolls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_code_key" ON "warehouses"("code");

-- CreateIndex
CREATE INDEX "warehouses_sortOrder_idx" ON "warehouses"("sortOrder");

-- CreateIndex
CREATE INDEX "zone_levels_warehouseId_sortOrder_idx" ON "zone_levels"("warehouseId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "zone_levels_warehouseId_code_key" ON "zone_levels"("warehouseId", "code");

-- CreateIndex
CREATE INDEX "aisles_zoneLevelId_sortOrder_idx" ON "aisles"("zoneLevelId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "aisles_zoneLevelId_code_key" ON "aisles"("zoneLevelId", "code");

-- CreateIndex
CREATE INDEX "storage_units_aisleId_sortOrder_idx" ON "storage_units"("aisleId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "storage_units_aisleId_code_key" ON "storage_units"("aisleId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "location_shelves_fullCode_key" ON "location_shelves"("fullCode");

-- CreateIndex
CREATE INDEX "location_shelves_fullCode_idx" ON "location_shelves"("fullCode");

-- CreateIndex
CREATE INDEX "location_shelves_warehouseSort_zoneSort_aisleSort_unitSort__idx" ON "location_shelves"("warehouseSort", "zoneSort", "aisleSort", "unitSort", "shelfSort");

-- CreateIndex
CREATE UNIQUE INDEX "location_shelves_storageUnitId_code_key" ON "location_shelves"("storageUnitId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "lines_name_key" ON "lines"("name");

-- CreateIndex
CREATE UNIQUE INDEX "supplies_sku_key" ON "supplies"("sku");

-- CreateIndex
CREATE INDEX "supplies_sku_idx" ON "supplies"("sku");

-- CreateIndex
CREATE INDEX "supplies_name_idx" ON "supplies"("name");

-- CreateIndex
CREATE INDEX "supplies_supplierCode_idx" ON "supplies"("supplierCode");

-- CreateIndex
CREATE INDEX "supplies_defaultLot_idx" ON "supplies"("defaultLot");

-- CreateIndex
CREATE INDEX "bom_items_supplyId_idx" ON "bom_items"("supplyId");

-- CreateIndex
CREATE UNIQUE INDEX "bom_items_lineId_supplyId_key" ON "bom_items"("lineId", "supplyId");

-- CreateIndex
CREATE INDEX "location_inventories_locationShelfId_supplyId_idx" ON "location_inventories"("locationShelfId", "supplyId");

-- CreateIndex
CREATE INDEX "location_inventories_supplyId_lotNumber_idx" ON "location_inventories"("supplyId", "lotNumber");

-- CreateIndex
CREATE INDEX "location_inventories_lotNumber_idx" ON "location_inventories"("lotNumber");

-- CreateIndex
CREATE UNIQUE INDEX "location_inventories_supplyId_locationShelfId_lotNumber_key" ON "location_inventories"("supplyId", "locationShelfId", "lotNumber");

-- CreateIndex
CREATE INDEX "inventory_transactions_supplyId_createdAt_idx" ON "inventory_transactions"("supplyId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_transactions_orderId_idx" ON "inventory_transactions"("orderId");

-- CreateIndex
CREATE INDEX "inventory_transactions_type_createdAt_idx" ON "inventory_transactions"("type", "createdAt");

-- CreateIndex
CREATE INDEX "orders_status_createdAt_idx" ON "orders"("status", "createdAt");

-- CreateIndex
CREATE INDEX "orders_lineId_idx" ON "orders"("lineId");

-- CreateIndex
CREATE INDEX "orders_createdByUserId_idx" ON "orders"("createdByUserId");

-- CreateIndex
CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");

-- CreateIndex
CREATE INDEX "order_items_supplyId_idx" ON "order_items"("supplyId");

-- CreateIndex
CREATE INDEX "order_items_pickWarehouseSort_pickZoneSort_pickAisleSort_pi_idx" ON "order_items"("pickWarehouseSort", "pickZoneSort", "pickAisleSort", "pickUnitSort", "pickShelfSort");

-- CreateIndex
CREATE UNIQUE INDEX "order_item_rolls_orderItemId_rollIndex_key" ON "order_item_rolls"("orderItemId", "rollIndex");

-- AddForeignKey
ALTER TABLE "zone_levels" ADD CONSTRAINT "zone_levels_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aisles" ADD CONSTRAINT "aisles_zoneLevelId_fkey" FOREIGN KEY ("zoneLevelId") REFERENCES "zone_levels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "storage_units" ADD CONSTRAINT "storage_units_aisleId_fkey" FOREIGN KEY ("aisleId") REFERENCES "aisles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_shelves" ADD CONSTRAINT "location_shelves_storageUnitId_fkey" FOREIGN KEY ("storageUnitId") REFERENCES "storage_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_defaultWarehouseId_fkey" FOREIGN KEY ("defaultWarehouseId") REFERENCES "warehouses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_defaultZoneLevelId_fkey" FOREIGN KEY ("defaultZoneLevelId") REFERENCES "zone_levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_defaultAisleId_fkey" FOREIGN KEY ("defaultAisleId") REFERENCES "aisles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_defaultStorageUnitId_fkey" FOREIGN KEY ("defaultStorageUnitId") REFERENCES "storage_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_defaultLocationShelfId_fkey" FOREIGN KEY ("defaultLocationShelfId") REFERENCES "location_shelves"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_items" ADD CONSTRAINT "bom_items_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_items" ADD CONSTRAINT "bom_items_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "supplies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_inventories" ADD CONSTRAINT "location_inventories_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "supplies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_inventories" ADD CONSTRAINT "location_inventories_locationShelfId_fkey" FOREIGN KEY ("locationShelfId") REFERENCES "location_shelves"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "supplies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_fromLocationShelfId_fkey" FOREIGN KEY ("fromLocationShelfId") REFERENCES "location_shelves"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_toLocationShelfId_fkey" FOREIGN KEY ("toLocationShelfId") REFERENCES "location_shelves"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "supplies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_pickLocationShelfId_fkey" FOREIGN KEY ("pickLocationShelfId") REFERENCES "location_shelves"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_rolls" ADD CONSTRAINT "order_item_rolls_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

