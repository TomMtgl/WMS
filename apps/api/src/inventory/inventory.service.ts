import { Injectable } from '@nestjs/common';
import { InventorySearchResponseDto } from '@wms/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Omnibus search by SKU, name, supplier code, lot number, or location fullCode.
   * Returns exact physical hierarchy + qty per location hit.
   */
  async search(
    query: string,
    storageUnitId?: string,
  ): Promise<InventorySearchResponseDto> {
    const q = query.trim();
    const unitId = storageUnitId?.trim() || undefined;
    if (!q && !unitId) {
      return { query: q, results: [] };
    }

    const contains = { contains: q, mode: 'insensitive' as const };
    const isExactShelf = /^[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+$/i.test(q);
    const isRackPrefix = /^[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+$/i.test(q);
    const locationFilter: Prisma.LocationShelfWhereInput = isExactShelf
      ? { fullCode: { equals: q, mode: 'insensitive' } }
      : isRackPrefix
        ? { fullCode: { startsWith: `${q}-`, mode: 'insensitive' } }
        : { fullCode: contains };

    const where: Prisma.LocationInventoryWhereInput = unitId
      ? {
          locationShelf: { storageUnitId: unitId },
          quantity: { gt: 0 },
        }
      : {
          OR: [
            { lotNumber: contains },
            { proveedor: contains },
            { locationShelf: locationFilter },
            {
              supply: {
                OR: [
                  { sku: contains },
                  { name: contains },
                  { supplierCode: contains },
                  { defaultLot: contains },
                ],
              },
            },
          ],
          quantity: { gt: 0 },
        };

    const inventories = await this.prisma.locationInventory.findMany({
      where,
      include: {
        supply: true,
        locationShelf: {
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
        },
      },
      orderBy: [
        { locationShelf: { warehouseSort: 'asc' } },
        { locationShelf: { zoneSort: 'asc' } },
        { locationShelf: { aisleSort: 'asc' } },
        { locationShelf: { unitSort: 'asc' } },
        { locationShelf: { shelfSort: 'asc' } },
      ],
      take: 100,
    });

    return {
      query: q,
      results: inventories.map((row) => {
        const shelf = row.locationShelf;
        const unit = shelf.storageUnit;
        const aisle = unit.aisle;
        const zone = aisle.zoneLevel;
        const warehouse = zone.warehouse;

        return {
          supplyId: row.supplyId,
          sku: row.supply.sku,
          name: row.supply.name,
          supplierCode: row.supply.supplierCode,
          proveedor: row.proveedor || row.supply.proveedor || null,
          lotNumber: row.lotNumber || null,
          quantity: Number(row.quantity),
          isVariable: row.supply.isVariable,
          zoneLevelId: zone.id,
          storageUnitId: unit.id,
          locationShelfId: shelf.id,
          location: {
            warehouse: warehouse.name,
            zoneLevel: zone.name,
            aisle: aisle.name,
            storageUnit: unit.name,
            shelf: shelf.code,
            fullCode: shelf.fullCode,
          },
        };
      }),
    };
  }

  async listByShelf(locationShelfId: string) {
    return this.prisma.locationInventory.findMany({
      where: { locationShelfId },
      include: { supply: true },
      orderBy: { supply: { sku: 'asc' } },
    });
  }

  async adjustQuantity(
    supplyId: string,
    locationShelfId: string,
    lotNumber: string,
    delta: Prisma.Decimal | number,
    proveedor = '',
  ) {
    const lot = lotNumber ?? '';
    const prov = proveedor ?? '';
    return this.prisma.locationInventory.upsert({
      where: {
        supplyId_locationShelfId_lotNumber_proveedor: {
          supplyId,
          locationShelfId,
          lotNumber: lot,
          proveedor: prov,
        },
      },
      create: {
        supplyId,
        locationShelfId,
        lotNumber: lot,
        proveedor: prov,
        quantity: delta,
      },
      update: {
        quantity: { increment: delta },
      },
    });
  }
}
