import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  locationCodeError,
  unitCodeError,
} from '@wms/shared';
import { AisleOrientation, StorageUnitType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type CreateShelfInput = {
  warehouseCode: string;
  warehouseName?: string;
  zoneCode: string;
  zoneName?: string;
  aisleCode: string;
  aisleName?: string;
  aisleOrientation?: AisleOrientation;
  unitCode: string;
  unitName?: string;
  unitType?: StorageUnitType;
  shelfCode: string;
  warehouseSort?: number;
  zoneSort?: number;
  aisleSort?: number;
  unitSort?: number;
  shelfSort?: number;
};

function assertLocationCode(
  kind: 'warehouse' | 'zone' | 'aisle' | 'shelf',
  code: string,
): void {
  const err = locationCodeError(kind, code);
  if (err) throw new BadRequestException(err);
}

function assertUnitCode(code: string, unitType: StorageUnitType): void {
  const err = unitCodeError(code, unitType);
  if (err) throw new BadRequestException(err);
}

function defaultAisleSize(orientation: AisleOrientation) {
  return orientation === AisleOrientation.VERTICAL
    ? { mapW: 90, mapH: 420 }
    : { mapW: 520, mapH: 70 };
}

/** Schematic defaults (~Deposito 2 scale: 21m ≈ 1000 map units). */
export function defaultUnitSize(unitType: StorageUnitType) {
  switch (unitType) {
    case StorageUnitType.CANTILEVER:
      return { mapW: 140, mapH: 160 };
    case StorageUnitType.OTHER:
      return { mapW: 70, mapH: 70 };
    case StorageUnitType.RACK:
    default:
      // ~1300mm x 2400mm footprint
      return { mapW: 62, mapH: 114 };
  }
}

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getHierarchyTree(includeInactive = false) {
    const activeFilter = includeInactive ? undefined : { active: true };
    return this.prisma.warehouse.findMany({
      where: activeFilter,
      orderBy: { sortOrder: 'asc' },
      include: {
        zoneLevels: {
          where: activeFilter,
          orderBy: { sortOrder: 'asc' },
          include: {
            aisles: {
              where: activeFilter,
              orderBy: { sortOrder: 'asc' },
              include: {
                storageUnits: {
                  where: activeFilter,
                  orderBy: { sortOrder: 'asc' },
                  include: {
                    shelves: {
                      where: activeFilter,
                      orderBy: { sortOrder: 'asc' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  buildFullCode(parts: {
    warehouseCode: string;
    zoneCode: string;
    aisleCode: string;
    unitCode: string;
    shelfCode: string;
  }): string {
    return [
      parts.warehouseCode,
      parts.zoneCode,
      parts.aisleCode,
      parts.unitCode,
      parts.shelfCode,
    ]
      .map((p) => p.trim().toUpperCase())
      .join('-');
  }

  findShelfByFullCode(fullCode: string) {
    return this.prisma.locationShelf.findUnique({
      where: { fullCode: fullCode.toUpperCase() },
      include: {
        storageUnit: {
          include: {
            aisle: {
              include: {
                zoneLevel: {
                  include: { warehouse: true },
                },
              },
            },
          },
        },
      },
    });
  }

  /**
   * Ensures the full 5-level path exists and returns the leaf shelf.
   * Used by Admin UI and master import of supplies.
   */
  async ensureLocationPath(input: CreateShelfInput) {
    const warehouseCode = input.warehouseCode.trim().toUpperCase();
    const zoneCode = input.zoneCode.trim().toUpperCase();
    const aisleCode = input.aisleCode.trim().toUpperCase();
    const unitCode = input.unitCode.trim().toUpperCase();
    const shelfCode = input.shelfCode.trim().toUpperCase();

    const unitType = input.unitType ?? StorageUnitType.RACK;

    assertLocationCode('warehouse', warehouseCode);
    assertLocationCode('zone', zoneCode);
    assertLocationCode('aisle', aisleCode);
    assertUnitCode(unitCode, unitType);
    assertLocationCode('shelf', shelfCode);

    const warehouseSort = input.warehouseSort ?? 0;
    const zoneSort = input.zoneSort ?? 0;
    const aisleSort = input.aisleSort ?? 0;
    const unitSort = input.unitSort ?? 0;
    const shelfSort = input.shelfSort ?? 0;

    const warehouse = await this.prisma.warehouse.upsert({
      where: { code: warehouseCode },
      update: {
        name: input.warehouseName?.trim() || warehouseCode,
        sortOrder: warehouseSort,
        active: true,
      },
      create: {
        code: warehouseCode,
        name: input.warehouseName?.trim() || warehouseCode,
        sortOrder: warehouseSort,
      },
    });

    const zone = await this.prisma.zoneLevel.upsert({
      where: {
        warehouseId_code: { warehouseId: warehouse.id, code: zoneCode },
      },
      update: {
        name: input.zoneName?.trim() || zoneCode,
        sortOrder: zoneSort,
        active: true,
      },
      create: {
        warehouseId: warehouse.id,
        code: zoneCode,
        name: input.zoneName?.trim() || zoneCode,
        sortOrder: zoneSort,
      },
    });

    const orientation =
      input.aisleOrientation ?? AisleOrientation.VERTICAL;
    const aisleDefaults = defaultAisleSize(orientation);

    const aisle = await this.prisma.aisle.upsert({
      where: { zoneLevelId_code: { zoneLevelId: zone.id, code: aisleCode } },
      update: {
        name: input.aisleName?.trim() || aisleCode,
        sortOrder: aisleSort,
        orientation,
        active: true,
      },
      create: {
        zoneLevelId: zone.id,
        code: aisleCode,
        name: input.aisleName?.trim() || aisleCode,
        sortOrder: aisleSort,
        orientation,
        mapW: aisleDefaults.mapW,
        mapH: aisleDefaults.mapH,
      },
    });

    const unitSize = defaultUnitSize(unitType);

    const unit = await this.prisma.storageUnit.upsert({
      where: { aisleId_code: { aisleId: aisle.id, code: unitCode } },
      update: {
        name: input.unitName?.trim() || unitCode,
        sortOrder: unitSort,
        unitType,
        active: true,
      },
      create: {
        aisleId: aisle.id,
        code: unitCode,
        name: input.unitName?.trim() || unitCode,
        sortOrder: unitSort,
        unitType,
        mapW: unitSize.mapW,
        mapH: unitSize.mapH,
      },
    });

    const fullCode = this.buildFullCode({
      warehouseCode,
      zoneCode,
      aisleCode,
      unitCode,
      shelfCode,
    });

    const shelf = await this.prisma.locationShelf.upsert({
      where: { fullCode },
      update: {
        code: shelfCode,
        storageUnitId: unit.id,
        sortOrder: shelfSort,
        warehouseSort,
        zoneSort,
        aisleSort,
        unitSort,
        shelfSort,
        active: true,
      },
      create: {
        storageUnitId: unit.id,
        code: shelfCode,
        fullCode,
        sortOrder: shelfSort,
        warehouseSort,
        zoneSort,
        aisleSort,
        unitSort,
        shelfSort,
      },
    });

    return {
      warehouse,
      zone,
      aisle,
      unit,
      shelf,
      fullCode,
    };
  }

  async deactivateShelf(fullCode: string) {
    const shelf = await this.prisma.locationShelf.findUnique({
      where: { fullCode: fullCode.toUpperCase() },
    });
    if (!shelf) {
      throw new NotFoundException(`Ubicación ${fullCode} no encontrada`);
    }
    return this.prisma.locationShelf.update({
      where: { id: shelf.id },
      data: { active: false },
    });
  }

  listZoneLevels() {
    return this.prisma.zoneLevel.findMany({
      where: { active: true },
      orderBy: [{ warehouse: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async getFloorMap(zoneLevelId: string) {
    const zone = await this.prisma.zoneLevel.findUnique({
      where: { id: zoneLevelId },
      include: {
        warehouse: true,
        aisles: {
          where: { active: true },
          orderBy: { sortOrder: 'asc' },
          include: {
            storageUnits: {
              where: { active: true },
              orderBy: { sortOrder: 'asc' },
              include: {
                shelves: {
                  where: { active: true },
                  orderBy: { sortOrder: 'asc' },
                  select: { fullCode: true },
                },
              },
            },
          },
        },
      },
    });

    if (!zone) {
      throw new NotFoundException(`Piso ${zoneLevelId} no encontrado`);
    }

    const aisles = zone.aisles.map((aisle) => ({
      id: aisle.id,
      code: aisle.code,
      name: aisle.name,
      orientation: aisle.orientation,
      mapX: aisle.mapX,
      mapY: aisle.mapY,
      mapW: aisle.mapW,
      mapH: aisle.mapH,
    }));

    const racks = zone.aisles.flatMap((aisle) =>
      aisle.storageUnits.map((unit) => ({
        id: unit.id,
        code: unit.code,
        name: unit.name,
        unitType: unit.unitType,
        aisleId: aisle.id,
        aisleCode: aisle.code,
        aisleName: aisle.name,
        mapX: unit.mapX,
        mapY: unit.mapY,
        mapW: unit.mapW,
        mapH: unit.mapH,
        fullCodes: unit.shelves.map((s) => s.fullCode),
      })),
    );

    return {
      zoneLevelId: zone.id,
      zoneCode: zone.code,
      zoneName: zone.name,
      warehouseId: zone.warehouse.id,
      warehouseCode: zone.warehouse.code,
      warehouseName: zone.warehouse.name,
      mapWidth: zone.mapWidth,
      mapHeight: zone.mapHeight,
      entranceX: zone.entranceX,
      entranceY: zone.entranceY,
      aisles,
      racks,
    };
  }

  async updateZoneEntrance(
    zoneLevelId: string,
    data: { entranceX: number; entranceY: number },
  ) {
    const zone = await this.prisma.zoneLevel.findUnique({
      where: { id: zoneLevelId },
    });
    if (!zone) {
      throw new NotFoundException(`Piso ${zoneLevelId} no encontrado`);
    }
    if (!Number.isFinite(data.entranceX) || !Number.isFinite(data.entranceY)) {
      throw new BadRequestException('entranceX y entranceY son obligatorios');
    }
    const entranceX = Math.max(0, Math.min(zone.mapWidth, data.entranceX));
    const entranceY = Math.max(0, Math.min(zone.mapHeight, data.entranceY));

    await this.prisma.zoneLevel.update({
      where: { id: zoneLevelId },
      data: { entranceX, entranceY },
    });

    return this.getFloorMap(zoneLevelId);
  }

  async clearZoneEntrance(zoneLevelId: string) {
    const zone = await this.prisma.zoneLevel.findUnique({
      where: { id: zoneLevelId },
    });
    if (!zone) {
      throw new NotFoundException(`Piso ${zoneLevelId} no encontrado`);
    }
    await this.prisma.zoneLevel.update({
      where: { id: zoneLevelId },
      data: { entranceX: null, entranceY: null },
    });
    return this.getFloorMap(zoneLevelId);
  }

  async updateStorageUnitMap(
    storageUnitId: string,
    data: {
      mapX?: number;
      mapY?: number;
      mapW?: number;
      mapH?: number;
      unitType?: StorageUnitType;
      aisleId?: string;
      code?: string;
    },
  ) {
    const unit = await this.prisma.storageUnit.findUnique({
      where: { id: storageUnitId },
      include: { shelves: true },
    });
    if (!unit) {
      throw new NotFoundException(`Rack ${storageUnitId} no encontrado`);
    }

    const mapX = data.mapX ?? unit.mapX;
    const mapY = data.mapY ?? unit.mapY;
    const placing = data.mapX != null || data.mapY != null;
    if (placing && (mapX == null || mapY == null || !Number.isFinite(mapX) || !Number.isFinite(mapY))) {
      throw new BadRequestException('mapX y mapY son obligatorios al ubicar');
    }

    const unitType = data.unitType ?? unit.unitType;
    const nextCode = data.code != null ? data.code.trim().toUpperCase() : unit.code;
    if (!nextCode) {
      throw new BadRequestException('El código del rack no puede estar vacío');
    }
    assertUnitCode(nextCode, unitType);

    const nextAisleId = data.aisleId ?? unit.aisleId;
    const identityChanged = nextAisleId !== unit.aisleId || nextCode !== unit.code;

    const applyPreset =
      data.unitType != null &&
      data.unitType !== unit.unitType &&
      data.mapW == null &&
      data.mapH == null;
    const preset = applyPreset ? defaultUnitSize(unitType) : null;

    if (!identityChanged) {
      return this.prisma.storageUnit.update({
        where: { id: storageUnitId },
        data: {
          ...(mapX != null ? { mapX } : {}),
          ...(mapY != null ? { mapY } : {}),
          ...(data.mapW != null ? { mapW: data.mapW } : {}),
          ...(data.mapH != null ? { mapH: data.mapH } : {}),
          ...(preset ? { mapW: preset.mapW, mapH: preset.mapH } : {}),
          ...(data.unitType != null ? { unitType: data.unitType } : {}),
        },
      });
    }

    const targetAisle = await this.prisma.aisle.findUnique({
      where: { id: nextAisleId },
      include: { zoneLevel: { include: { warehouse: true } } },
    });
    if (!targetAisle) {
      throw new NotFoundException(`Pasillo ${nextAisleId} no encontrado`);
    }

    const duplicate = await this.prisma.storageUnit.findFirst({
      where: {
        aisleId: nextAisleId,
        code: nextCode,
        id: { not: storageUnitId },
      },
    });
    if (duplicate) {
      throw new BadRequestException(
        `Ya existe el rack ${nextCode} en el pasillo ${targetAisle.code}`,
      );
    }

    const unitSort = Number.parseInt(nextCode.replace(/\D+/g, ''), 10) || 0;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.storageUnit.update({
        where: { id: storageUnitId },
        data: {
          aisleId: nextAisleId,
          code: nextCode,
          name: nextCode,
          sortOrder: unitSort,
          ...(mapX != null ? { mapX } : {}),
          ...(mapY != null ? { mapY } : {}),
          ...(data.mapW != null ? { mapW: data.mapW } : {}),
          ...(data.mapH != null ? { mapH: data.mapH } : {}),
          ...(preset ? { mapW: preset.mapW, mapH: preset.mapH } : {}),
          ...(data.unitType != null ? { unitType: data.unitType } : {}),
        },
      });

      for (const shelf of unit.shelves) {
        const fullCode = this.buildFullCode({
          warehouseCode: targetAisle.zoneLevel.warehouse.code,
          zoneCode: targetAisle.zoneLevel.code,
          aisleCode: targetAisle.code,
          unitCode: nextCode,
          shelfCode: shelf.code,
        });
        await tx.locationShelf.update({
          where: { id: shelf.id },
          data: {
            fullCode,
            aisleSort: targetAisle.sortOrder,
            unitSort,
          },
        });
      }

      return updated;
    });
  }

  async updateAisleMap(
    aisleId: string,
    data: {
      mapX?: number;
      mapY?: number;
      mapW?: number;
      mapH?: number;
      orientation?: AisleOrientation;
      code?: string;
      name?: string;
    },
  ) {
    const aisle = await this.prisma.aisle.findUnique({
      where: { id: aisleId },
    });
    if (!aisle) {
      throw new NotFoundException(`Pasillo ${aisleId} no encontrado`);
    }

    const mapX = data.mapX ?? aisle.mapX;
    const mapY = data.mapY ?? aisle.mapY;
    const placing = data.mapX != null || data.mapY != null;
    if (
      placing &&
      (mapX == null ||
        mapY == null ||
        !Number.isFinite(mapX) ||
        !Number.isFinite(mapY))
    ) {
      throw new BadRequestException('mapX y mapY son obligatorios al ubicar');
    }

    const orientation = data.orientation ?? aisle.orientation;
    const code = (data.code ?? aisle.code).trim().toUpperCase();
    assertLocationCode('aisle', code);

    const orientationChanged =
      data.orientation != null && data.orientation !== aisle.orientation;
    const sizeDefaults =
      orientationChanged && data.mapW == null && data.mapH == null
        ? defaultAisleSize(orientation)
        : null;

    return this.prisma.aisle.update({
      where: { id: aisleId },
      data: {
        ...(mapX != null ? { mapX } : {}),
        ...(mapY != null ? { mapY } : {}),
        ...(data.mapW != null ? { mapW: data.mapW } : {}),
        ...(data.mapH != null ? { mapH: data.mapH } : {}),
        ...(sizeDefaults
          ? { mapW: sizeDefaults.mapW, mapH: sizeDefaults.mapH }
          : {}),
        orientation,
        code,
        ...(data.name != null ? { name: data.name.trim() || code } : {}),
      },
    });
  }

  async createAisle(data: {
    zoneLevelId: string;
    code: string;
    name?: string;
    orientation: AisleOrientation;
  }) {
    const zone = await this.prisma.zoneLevel.findUnique({
      where: { id: data.zoneLevelId },
    });
    if (!zone) {
      throw new NotFoundException('Piso no encontrado');
    }
    const code = data.code.trim().toUpperCase();
    assertLocationCode('aisle', code);
    const size = defaultAisleSize(data.orientation);

    return this.prisma.aisle.create({
      data: {
        zoneLevelId: data.zoneLevelId,
        code,
        name: data.name?.trim() || `Pasillo ${code}`,
        orientation: data.orientation,
        mapW: size.mapW,
        mapH: size.mapH,
      },
    });
  }

  async createStorageUnit(data: {
    aisleId: string;
    code: string;
    name?: string;
    unitType?: StorageUnitType;
  }) {
    const aisle = await this.prisma.aisle.findUnique({
      where: { id: data.aisleId },
    });
    if (!aisle) {
      throw new NotFoundException('Pasillo no encontrado');
    }
    const code = data.code.trim().toUpperCase();
    const unitType = data.unitType ?? StorageUnitType.RACK;
    assertUnitCode(code, unitType);
    const size = defaultUnitSize(unitType);

    try {
      return await this.prisma.storageUnit.create({
        data: {
          aisleId: data.aisleId,
          code,
          name: data.name?.trim() || code,
          unitType,
          mapW: size.mapW,
          mapH: size.mapH,
        },
      });
    } catch {
      throw new BadRequestException(
        `Ya existe el rack ${code} en pasillo ${aisle.code}`,
      );
    }
  }
}
