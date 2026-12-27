import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SuppliesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(activeOnly = true) {
    return this.prisma.supply.findMany({
      where: activeOnly ? { active: true } : undefined,
      orderBy: { sku: 'asc' },
      include: {
        defaultLocationShelf: {
          select: { id: true, fullCode: true, code: true },
        },
        suppliers: {
          orderBy: { proveedor: 'asc' },
        },
        inventories: {
          include: {
            locationShelf: {
              select: { id: true, fullCode: true, code: true },
            },
          },
          orderBy: { quantity: 'desc' },
        },
      },
      take: 500,
    });
  }

  findBySku(sku: string) {
    return this.prisma.supply.findUnique({
      where: { sku },
      include: {
        defaultLocationShelf: true,
        inventories: {
          include: { locationShelf: true },
        },
      },
    });
  }

  /**
   * Associates a supply with a physical shelf:
   * - sets default location path on the supply
   * - upserts LocationInventory (stock) at that shelf + lot
   */
  async assignLocation(params: {
    sku: string;
    fullCode: string;
    quantity?: number;
    lotNumber?: string;
    proveedor?: string;
    setAsDefault?: boolean;
  }) {
    const supply = await this.prisma.supply.findUnique({
      where: { sku: params.sku },
    });
    if (!supply) {
      throw new NotFoundException(`Insumo ${params.sku} no encontrado`);
    }

    const shelf = await this.prisma.locationShelf.findUnique({
      where: { fullCode: params.fullCode.toUpperCase() },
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
    if (!shelf || !shelf.active) {
      throw new BadRequestException(
        `Ubicación ${params.fullCode} no existe o está inactiva`,
      );
    }

    const unit = shelf.storageUnit;
    const aisle = unit.aisle;
    const zone = aisle.zoneLevel;
    const warehouse = zone.warehouse;
    const lotNumber = (params.lotNumber ?? supply.defaultLot ?? '').trim();
    const setAsDefault = params.setAsDefault !== false;
    const quantity =
      params.quantity != null ? new Decimal(params.quantity) : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (setAsDefault) {
        await tx.supply.update({
          where: { id: supply.id },
          data: {
            defaultWarehouseId: warehouse.id,
            defaultZoneLevelId: zone.id,
            defaultAisleId: aisle.id,
            defaultStorageUnitId: unit.id,
            defaultLocationShelfId: shelf.id,
            ...(lotNumber ? { defaultLot: lotNumber } : {}),
          },
        });
      }

      const proveedor = (params.proveedor ?? '').trim();

      if (quantity != null) {
        await tx.locationInventory.upsert({
          where: {
            supplyId_locationShelfId_lotNumber_proveedor: {
              supplyId: supply.id,
              locationShelfId: shelf.id,
              lotNumber,
              proveedor,
            },
          },
          update: { quantity },
          create: {
            supplyId: supply.id,
            locationShelfId: shelf.id,
            lotNumber,
            proveedor,
            quantity,
          },
        });
      } else {
        // Ensure a stock row exists even at 0 so the association is visible
        await tx.locationInventory.upsert({
          where: {
            supplyId_locationShelfId_lotNumber_proveedor: {
              supplyId: supply.id,
              locationShelfId: shelf.id,
              lotNumber,
              proveedor,
            },
          },
          update: {},
          create: {
            supplyId: supply.id,
            locationShelfId: shelf.id,
            lotNumber,
            proveedor,
            quantity: 0,
          },
        });
      }

      return tx.supply.findUnique({
        where: { id: supply.id },
        include: {
          defaultLocationShelf: {
            select: { id: true, fullCode: true, code: true },
          },
          inventories: {
            include: {
              locationShelf: {
                select: { id: true, fullCode: true, code: true },
              },
            },
            orderBy: { quantity: 'desc' },
          },
        },
      });
    });

    return updated;
  }

  /**
   * Removes stock rows for a supply at a shelf.
   * If that shelf was the default, clears it (or points to another remaining inventory).
   */
  async removeLocation(params: {
    sku: string;
    fullCode: string;
    lotNumber?: string;
    proveedor?: string;
  }) {
    const supply = await this.prisma.supply.findUnique({
      where: { sku: params.sku },
    });
    if (!supply) {
      throw new NotFoundException(`Insumo ${params.sku} no encontrado`);
    }

    const shelf = await this.prisma.locationShelf.findUnique({
      where: { fullCode: params.fullCode.toUpperCase() },
    });
    if (!shelf) {
      throw new BadRequestException(`Ubicación ${params.fullCode} no existe`);
    }

    const deleted = await this.prisma.locationInventory.deleteMany({
      where: {
        supplyId: supply.id,
        locationShelfId: shelf.id,
        ...(params.lotNumber != null ? { lotNumber: params.lotNumber } : {}),
        ...(params.proveedor != null ? { proveedor: params.proveedor } : {}),
      },
    });
    if (deleted.count === 0) {
      throw new NotFoundException(
        `No hay stock de ${params.sku} en ${params.fullCode}`,
      );
    }

    if (supply.defaultLocationShelfId === shelf.id) {
      const next = await this.prisma.locationInventory.findFirst({
        where: { supplyId: supply.id, quantity: { gt: 0 } },
        include: {
          locationShelf: {
            include: {
              storageUnit: {
                include: {
                  aisle: { include: { zoneLevel: true } },
                },
              },
            },
          },
        },
        orderBy: { quantity: 'desc' },
      });

      if (next) {
        const nextShelf = next.locationShelf;
        const unit = nextShelf.storageUnit;
        const aisle = unit.aisle;
        const zone = aisle.zoneLevel;
        await this.prisma.supply.update({
          where: { id: supply.id },
          data: {
            defaultWarehouseId: zone.warehouseId,
            defaultZoneLevelId: zone.id,
            defaultAisleId: aisle.id,
            defaultStorageUnitId: unit.id,
            defaultLocationShelfId: nextShelf.id,
          },
        });
      } else {
        await this.prisma.supply.update({
          where: { id: supply.id },
          data: {
            defaultWarehouseId: null,
            defaultZoneLevelId: null,
            defaultAisleId: null,
            defaultStorageUnitId: null,
            defaultLocationShelfId: null,
          },
        });
      }
    }

    return this.prisma.supply.findUnique({
      where: { id: supply.id },
      include: {
        defaultLocationShelf: {
          select: { id: true, fullCode: true, code: true },
        },
        suppliers: {
          orderBy: { proveedor: 'asc' },
        },
        inventories: {
          include: {
            locationShelf: {
              select: { id: true, fullCode: true, code: true },
            },
          },
          orderBy: { quantity: 'desc' },
        },
      },
    });
  }

  async createSupply(data: {
    sku: string;
    name: string;
    unit?: string;
    supplierCode?: string;
    isVariable?: boolean;
    description?: string;
  }) {
    const sku = data.sku.trim().toUpperCase();
    if (!sku || !data.name.trim()) {
      throw new BadRequestException('sku y nombre son obligatorios');
    }
    const existing = await this.prisma.supply.findUnique({ where: { sku } });
    if (existing) {
      throw new BadRequestException(`Ya existe el SKU ${sku}`);
    }
    return this.prisma.supply.create({
      data: {
        sku,
        name: data.name.trim(),
        unit: data.unit?.trim() || 'u',
        supplierCode: data.supplierCode?.trim() || null,
        isVariable: data.isVariable ?? false,
        description: data.description?.trim() || null,
      },
      include: {
        defaultLocationShelf: true,
        inventories: true,
      },
    });
  }
}
