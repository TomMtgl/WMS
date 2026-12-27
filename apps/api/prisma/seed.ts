import {
  AisleOrientation,
  PrismaClient,
  StorageUnitType,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Clears demo catalog / orders.
 * By default keeps the warehouse layout (map positions, custom racks).
 * Pass wipeLayout=true (or SEED_RESET_LAYOUT=1) for a full layout rebuild.
 */
async function resetDemoData(opts: { wipeLayout: boolean }) {
  await prisma.inventoryTransaction.deleteMany();
  await prisma.orderItemRoll.deleteMany();
  await prisma.orderItemAllocation.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.locationInventory.deleteMany();
  await prisma.bomItem.deleteMany();

  await prisma.supply.updateMany({
    data: {
      defaultWarehouseId: null,
      defaultZoneLevelId: null,
      defaultAisleId: null,
      defaultStorageUnitId: null,
      defaultLocationShelfId: null,
    },
  });

  await prisma.line.deleteMany();
  await prisma.supply.deleteMany();

  if (opts.wipeLayout) {
    await prisma.locationShelf.deleteMany();
    await prisma.storageUnit.deleteMany();
    await prisma.aisle.deleteMany();
    await prisma.zoneLevel.deleteMany();
    await prisma.warehouse.deleteMany();
  }
}

/** Creates hierarchy path; warehouses/zones/aisles are upserted within one seed run. */
async function ensureShelfPath(params: {
  warehouseCode: string;
  warehouseName: string;
  warehouseSort: number;
  zoneCode: string;
  zoneName: string;
  zoneSort: number;
  aisleCode: string;
  aisleName: string;
  aisleSort: number;
  aisleOrientation?: AisleOrientation;
  unitCode: string;
  unitName: string;
  unitSort: number;
  unitType?: StorageUnitType;
  shelfCode: string;
  shelfSort: number;
}) {
  const orientation = params.aisleOrientation ?? AisleOrientation.VERTICAL;
  const unitType = params.unitType ?? StorageUnitType.RACK;

  const warehouse = await prisma.warehouse.upsert({
    where: { code: params.warehouseCode },
    update: {
      name: params.warehouseName,
      sortOrder: params.warehouseSort,
      active: true,
    },
    create: {
      code: params.warehouseCode,
      name: params.warehouseName,
      sortOrder: params.warehouseSort,
    },
  });

  const zone = await prisma.zoneLevel.upsert({
    where: {
      warehouseId_code: {
        warehouseId: warehouse.id,
        code: params.zoneCode,
      },
    },
    update: {
      name: params.zoneName,
      sortOrder: params.zoneSort,
      active: true,
    },
    create: {
      warehouseId: warehouse.id,
      code: params.zoneCode,
      name: params.zoneName,
      sortOrder: params.zoneSort,
    },
  });

  const aisle = await prisma.aisle.upsert({
    where: {
      zoneLevelId_code: {
        zoneLevelId: zone.id,
        code: params.aisleCode,
      },
    },
    update: {
      name: params.aisleName,
      sortOrder: params.aisleSort,
      orientation,
      active: true,
    },
    create: {
      zoneLevelId: zone.id,
      code: params.aisleCode,
      name: params.aisleName,
      sortOrder: params.aisleSort,
      orientation,
      mapW: orientation === AisleOrientation.VERTICAL ? 90 : 520,
      mapH: orientation === AisleOrientation.VERTICAL ? 420 : 70,
    },
  });

  const unit = await prisma.storageUnit.upsert({
    where: {
      aisleId_code: { aisleId: aisle.id, code: params.unitCode },
    },
    update: {
      name: params.unitName,
      sortOrder: params.unitSort,
      unitType,
      active: true,
    },
    create: {
      aisleId: aisle.id,
      code: params.unitCode,
      name: params.unitName,
      sortOrder: params.unitSort,
      unitType,
      mapW: unitType === StorageUnitType.CANTILEVER ? 140 : 62,
      mapH: unitType === StorageUnitType.CANTILEVER ? 160 : 114,
    },
  });

  const fullCode = [
    params.warehouseCode,
    params.zoneCode,
    params.aisleCode,
    params.unitCode,
    params.shelfCode,
  ]
    .map((p) => p.toUpperCase())
    .join('-');

  const shelf = await prisma.locationShelf.upsert({
    where: { fullCode },
    update: {
      code: params.shelfCode,
      sortOrder: params.shelfSort,
      warehouseSort: params.warehouseSort,
      zoneSort: params.zoneSort,
      aisleSort: params.aisleSort,
      unitSort: params.unitSort,
      shelfSort: params.shelfSort,
      active: true,
      storageUnitId: unit.id,
    },
    create: {
      storageUnitId: unit.id,
      code: params.shelfCode,
      fullCode,
      sortOrder: params.shelfSort,
      warehouseSort: params.warehouseSort,
      zoneSort: params.zoneSort,
      aisleSort: params.aisleSort,
      unitSort: params.unitSort,
      shelfSort: params.shelfSort,
    },
  });

  return { warehouse, zone, aisle, unit, shelf, fullCode };
}

async function main() {
  const forceLayout = process.env.SEED_RESET_LAYOUT === '1';
  const hasLayout = !!(await prisma.warehouse.findFirst({
    where: { code: 'A1' },
  }));
  const wipeLayout = forceLayout || !hasLayout;

  console.log(
    wipeLayout
      ? 'Resetting demo data (layout included)…'
      : 'Resetting demo data (keeping map layout)…',
  );
  await resetDemoData({ wipeLayout });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@wms.local' },
    update: { role: UserRole.ADMIN, active: true },
    create: {
      email: 'admin@wms.local',
      name: 'Admin',
      passwordHash: 'CHANGE_ME',
      role: UserRole.ADMIN,
    },
  });

  await prisma.user.upsert({
    where: { email: 'armador@wms.local' },
    update: { role: UserRole.ARMADOR, active: true },
    create: {
      email: 'armador@wms.local',
      name: 'Armador Demo',
      passwordHash: 'CHANGE_ME',
      role: UserRole.ARMADOR,
    },
  });

  await prisma.user.upsert({
    where: { email: 'validador@wms.local' },
    update: { role: UserRole.VALIDADOR, active: true },
    create: {
      email: 'validador@wms.local',
      name: 'Validador Demo',
      passwordHash: 'CHANGE_ME',
      role: UserRole.VALIDADOR,
    },
  });

  await prisma.user.upsert({
    where: { email: 'exportador@wms.local' },
    update: { role: UserRole.EXPORTADOR, active: true },
    create: {
      email: 'exportador@wms.local',
      name: 'Exportador Demo',
      passwordHash: 'CHANGE_ME',
      role: UserRole.EXPORTADOR,
    },
  });

  // Demo tree: A1 / P1|P2 / P# / R#|C# / N#
  const filmPrimary = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P1',
    zoneName: 'Piso 1',
    zoneSort: 1,
    aisleCode: 'P3',
    aisleName: 'Pasillo 3',
    aisleSort: 3,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'R8',
    unitName: 'Rack 8',
    unitSort: 8,
    shelfCode: 'N2',
    shelfSort: 2,
  });

  // Second rack with same SKU (multi-location demo)
  const filmAlt = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P1',
    zoneName: 'Piso 1',
    zoneSort: 1,
    aisleCode: 'P1',
    aisleName: 'Pasillo 1',
    aisleSort: 1,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'R2',
    unitName: 'Rack 2',
    unitSort: 2,
    shelfCode: 'N1',
    shelfSort: 1,
  });

  const tintaShelf = filmAlt; // tinta lives on P1-P1-R2-N1

  const sHoriz = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P1',
    zoneName: 'Piso 1',
    zoneSort: 1,
    aisleCode: 'PH',
    aisleName: 'Pasillo H',
    aisleSort: 10,
    aisleOrientation: AisleOrientation.HORIZONTAL,
    unitCode: 'R1',
    unitName: 'Rack 1',
    unitSort: 1,
    shelfCode: 'N1',
    shelfSort: 1,
  });

  const solventeShelf = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P2',
    zoneName: 'Piso 2',
    zoneSort: 2,
    aisleCode: 'P5',
    aisleName: 'Pasillo 5',
    aisleSort: 5,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'C1',
    unitName: 'Cantilever 1',
    unitSort: 1,
    unitType: StorageUnitType.CANTILEVER,
    shelfCode: 'N3',
    shelfSort: 3,
  });

  const rackP1R4 = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P1',
    zoneName: 'Piso 1',
    zoneSort: 1,
    aisleCode: 'P1',
    aisleName: 'Pasillo 1',
    aisleSort: 1,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'R4',
    unitName: 'Rack 4',
    unitSort: 4,
    shelfCode: 'N1',
    shelfSort: 1,
  });

  const rackP1R6 = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P1',
    zoneName: 'Piso 1',
    zoneSort: 1,
    aisleCode: 'P3',
    aisleName: 'Pasillo 3',
    aisleSort: 3,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'R6',
    unitName: 'Rack 6',
    unitSort: 6,
    shelfCode: 'N1',
    shelfSort: 1,
  });

  const rackP2R2 = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P2',
    zoneName: 'Piso 2',
    zoneSort: 2,
    aisleCode: 'P5',
    aisleName: 'Pasillo 5',
    aisleSort: 5,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'R2',
    unitName: 'Rack 2',
    unitSort: 2,
    shelfCode: 'N1',
    shelfSort: 1,
  });

  const rackP2R3 = await ensureShelfPath({
    warehouseCode: 'A1',
    warehouseName: 'Almacén Principal',
    warehouseSort: 1,
    zoneCode: 'P2',
    zoneName: 'Piso 2',
    zoneSort: 2,
    aisleCode: 'P5',
    aisleName: 'Pasillo 5',
    aisleSort: 5,
    aisleOrientation: AisleOrientation.VERTICAL,
    unitCode: 'R3',
    unitName: 'Rack 3',
    unitSort: 3,
    shelfCode: 'N2',
    shelfSort: 2,
  });

  await prisma.zoneLevel.update({
    where: { id: filmPrimary.zone.id },
    data: { mapWidth: 1000, mapHeight: 600 },
  });
  await prisma.zoneLevel.update({
    where: { id: solventeShelf.zone.id },
    data: { mapWidth: 1000, mapHeight: 600 },
  });

  // Only stamp demo map coordinates on a fresh / forced layout rebuild.
  // Re-seeding must not overwrite racks the user already placed.
  if (wipeLayout) {
    await prisma.aisle.update({
      where: { id: filmAlt.aisle.id },
      data: {
        mapX: 100,
        mapY: 80,
        mapW: 90,
        mapH: 420,
        orientation: AisleOrientation.VERTICAL,
      },
    });
    await prisma.aisle.update({
      where: { id: filmPrimary.aisle.id },
      data: {
        mapX: 300,
        mapY: 80,
        mapW: 90,
        mapH: 420,
        orientation: AisleOrientation.VERTICAL,
      },
    });
    await prisma.aisle.update({
      where: { id: sHoriz.aisle.id },
      data: {
        mapX: 80,
        mapY: 480,
        mapW: 520,
        mapH: 70,
        orientation: AisleOrientation.HORIZONTAL,
      },
    });
    await prisma.aisle.update({
      where: { id: solventeShelf.aisle.id },
      data: {
        mapX: 180,
        mapY: 100,
        mapW: 90,
        mapH: 400,
        orientation: AisleOrientation.VERTICAL,
      },
    });

    await prisma.storageUnit.update({
      where: { id: filmAlt.unit.id },
      data: {
        mapX: 120,
        mapY: 140,
        mapW: 62,
        mapH: 114,
        unitType: StorageUnitType.RACK,
      },
    });
    await prisma.storageUnit.update({
      where: { id: rackP1R4.unit.id },
      data: {
        mapX: 120,
        mapY: 270,
        mapW: 62,
        mapH: 114,
        unitType: StorageUnitType.RACK,
      },
    });
    await prisma.storageUnit.update({
      where: { id: filmPrimary.unit.id },
      data: {
        mapX: 320,
        mapY: 140,
        mapW: 62,
        mapH: 114,
        unitType: StorageUnitType.RACK,
      },
    });
    await prisma.storageUnit.update({
      where: { id: rackP1R6.unit.id },
      data: {
        mapX: 320,
        mapY: 270,
        mapW: 62,
        mapH: 114,
        unitType: StorageUnitType.RACK,
      },
    });
    await prisma.storageUnit.update({
      where: { id: sHoriz.unit.id },
      data: {
        mapX: 200,
        mapY: 490,
        mapW: 62,
        mapH: 45,
        unitType: StorageUnitType.RACK,
      },
    });
    await prisma.storageUnit.update({
      where: { id: solventeShelf.unit.id },
      data: {
        mapX: 200,
        mapY: 120,
        mapW: 140,
        mapH: 140,
        unitType: StorageUnitType.CANTILEVER,
      },
    });
    await prisma.storageUnit.update({
      where: { id: rackP2R2.unit.id },
      data: {
        mapX: 200,
        mapY: 290,
        mapW: 62,
        mapH: 100,
        unitType: StorageUnitType.RACK,
      },
    });
    await prisma.storageUnit.update({
      where: { id: rackP2R3.unit.id },
      data: {
        mapX: 280,
        mapY: 290,
        mapW: 62,
        mapH: 100,
        unitType: StorageUnitType.RACK,
      },
    });
  } else {
    console.log('  keeping existing aisle/rack map positions');
  }

  type ShelfPath = Awaited<ReturnType<typeof ensureShelfPath>>;

  async function upsertSupply(params: {
    sku: string;
    name: string;
    unit: string;
    supplierCode: string;
    shelf: ShelfPath;
    quantity: number;
    isVariable?: boolean;
    trilayUnit?: string;
    trilayConversionFactor?: number;
    description?: string;
    extraShelves?: Array<{ shelf: ShelfPath; quantity: number }>;
  }) {
    const supply = await prisma.supply.create({
      data: {
        sku: params.sku,
        name: params.name,
        supplierCode: params.supplierCode,
        unit: params.unit,
        description: params.description ?? null,
        isVariable: params.isVariable ?? false,
        trilayUnit: params.trilayUnit ?? params.unit.toUpperCase(),
        trilayConversionFactor: params.trilayConversionFactor ?? 1,
        defaultWarehouseId: params.shelf.warehouse.id,
        defaultZoneLevelId: params.shelf.zone.id,
        defaultAisleId: params.shelf.aisle.id,
        defaultStorageUnitId: params.shelf.unit.id,
        defaultLocationShelfId: params.shelf.shelf.id,
      },
    });

    await prisma.locationInventory.create({
      data: {
        supplyId: supply.id,
        locationShelfId: params.shelf.shelf.id,
        quantity: params.quantity,
      },
    });

    for (const extra of params.extraShelves ?? []) {
      await prisma.locationInventory.create({
        data: {
          supplyId: supply.id,
          locationShelfId: extra.shelf.shelf.id,
          quantity: extra.quantity,
        },
      });
    }

    return supply;
  }

  const line = await prisma.line.create({
    data: { name: 'Línea 120', active: true },
  });

  const lineEtiquetas = await prisma.line.create({
    data: { name: 'Etiquetas Soft', active: true },
  });

  const film = await upsertSupply({
    sku: 'TRI-FILM-120',
    name: 'Film PVC 120mic',
    supplierCode: 'PROV-FILM',
    unit: 'm',
    isVariable: true,
    trilayUnit: 'KG',
    trilayConversionFactor: 0.45,
    description: 'Film variable por rollo',
    shelf: filmPrimary,
    quantity: 850,
    extraShelves: [{ shelf: filmAlt, quantity: 200 }],
  });

  const tinta = await upsertSupply({
    sku: 'TRI-TINTA-CY',
    name: 'Tinta Cyan',
    supplierCode: 'PROV-TINTA',
    unit: 'lt',
    shelf: tintaShelf,
    quantity: 40,
  });

  const solvente = await upsertSupply({
    sku: 'TRI-SOLV-01',
    name: 'Solvente Limpieza',
    supplierCode: 'PROV-SOLV',
    unit: 'lt',
    shelf: solventeShelf,
    quantity: 120,
  });

  const extras = await Promise.all([
    upsertSupply({
      sku: 'TRI-TINTA-MG',
      name: 'Tinta Magenta',
      supplierCode: 'PROV-TINTA',
      unit: 'lt',
      shelf: rackP1R4,
      quantity: 35,
    }),
    upsertSupply({
      sku: 'TRI-TINTA-YE',
      name: 'Tinta Yellow',
      supplierCode: 'PROV-TINTA',
      unit: 'lt',
      shelf: rackP1R4,
      quantity: 28,
    }),
    upsertSupply({
      sku: 'TRI-TINTA-BK',
      name: 'Tinta Black',
      supplierCode: 'PROV-TINTA',
      unit: 'lt',
      shelf: rackP1R6,
      quantity: 50,
    }),
    upsertSupply({
      sku: 'TRI-FILM-80',
      name: 'Film PVC 80mic',
      supplierCode: 'PROV-FILM',
      unit: 'm',
      isVariable: true,
      trilayUnit: 'KG',
      trilayConversionFactor: 0.32,
      shelf: rackP1R6,
      quantity: 600,
      extraShelves: [{ shelf: sHoriz, quantity: 150 }],
    }),
    upsertSupply({
      sku: 'TRI-FILM-150',
      name: 'Film PVC 150mic',
      supplierCode: 'PROV-FILM',
      unit: 'm',
      isVariable: true,
      trilayUnit: 'KG',
      trilayConversionFactor: 0.55,
      shelf: filmPrimary,
      quantity: 420,
    }),
    upsertSupply({
      sku: 'TRI-ADH-01',
      name: 'Adhesivo Hotmelt',
      supplierCode: 'PROV-ADH',
      unit: 'kg',
      shelf: rackP2R2,
      quantity: 85,
    }),
    upsertSupply({
      sku: 'TRI-ADH-02',
      name: 'Adhesivo Acrílico',
      supplierCode: 'PROV-ADH',
      unit: 'kg',
      shelf: rackP2R2,
      quantity: 60,
    }),
    upsertSupply({
      sku: 'TRI-CINTA-50',
      name: 'Cinta Embalaje 50mm',
      supplierCode: 'PROV-PACK',
      unit: 'u',
      shelf: rackP2R3,
      quantity: 240,
    }),
    upsertSupply({
      sku: 'TRI-CLISE-A',
      name: 'Clisé Fotopolímero A',
      supplierCode: 'PROV-CLISE',
      unit: 'u',
      shelf: rackP2R3,
      quantity: 12,
    }),
    upsertSupply({
      sku: 'TRI-ANIL-200',
      name: 'Anilox 200 LPI',
      supplierCode: 'PROV-ANIL',
      unit: 'u',
      shelf: solventeShelf,
      quantity: 4,
    }),
    upsertSupply({
      sku: 'TRI-PAPEL-80',
      name: 'Papel Couche 80g',
      supplierCode: 'PROV-PAPEL',
      unit: 'kg',
      shelf: sHoriz,
      quantity: 320,
    }),
    upsertSupply({
      sku: 'TRI-LINER-W',
      name: 'Liner Siliconado Blanco',
      supplierCode: 'PROV-LINER',
      unit: 'm',
      isVariable: true,
      shelf: rackP1R4,
      quantity: 1100,
      extraShelves: [{ shelf: rackP2R3, quantity: 300 }],
    }),
    upsertSupply({
      sku: 'TRI-CORE-76',
      name: 'Tubo Cartón 76mm',
      supplierCode: 'PROV-PACK',
      unit: 'u',
      shelf: rackP2R2,
      quantity: 180,
    }),
    upsertSupply({
      sku: 'TRI-CLEAN-GEL',
      name: 'Gel Limpieza Rodillos',
      supplierCode: 'PROV-SOLV',
      unit: 'kg',
      shelf: solventeShelf,
      quantity: 22,
    }),
  ]);

  await prisma.bomItem.create({
    data: { lineId: line.id, supplyId: film.id, baseQuantity: 100 },
  });
  await prisma.bomItem.create({
    data: { lineId: line.id, supplyId: tinta.id, baseQuantity: 2.5 },
  });
  await prisma.bomItem.create({
    data: { lineId: line.id, supplyId: solvente.id, baseQuantity: 1 },
  });

  const [tintaMg, , , film80, , adh01] = extras;
  await prisma.bomItem.create({
    data: { lineId: lineEtiquetas.id, supplyId: film80.id, baseQuantity: 80 },
  });
  await prisma.bomItem.create({
    data: { lineId: lineEtiquetas.id, supplyId: tintaMg.id, baseQuantity: 1.5 },
  });
  await prisma.bomItem.create({
    data: { lineId: lineEtiquetas.id, supplyId: adh01.id, baseQuantity: 3 },
  });

  const supplyCount = 3 + extras.length;
  console.log('Seed complete (demo-ready)');
  console.log(`  admin=${admin.email}`);
  console.log(
    `  shelves=${filmPrimary.fullCode}, ${filmAlt.fullCode}, ${solventeShelf.fullCode}`,
  );
  console.log('  film also at', filmAlt.fullCode, '(multi-rack)');
  console.log(`  supplies=${supplyCount} (demo catalog)`);
  console.log('  lines=Línea 120, Etiquetas Soft');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
