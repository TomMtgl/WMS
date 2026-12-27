import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, QualityStatus } from '@wms/shared';
import { InventoryTxType, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.CREADO]: [OrderStatus.EN_ARMADO, OrderStatus.CANCELADO],
  [OrderStatus.EN_ARMADO]: [
    OrderStatus.REVISION_DEPOSITO,
    OrderStatus.CANCELADO,
  ],
  [OrderStatus.REVISION_DEPOSITO]: [
    OrderStatus.CONTROL_LINEA,
    OrderStatus.CANCELADO,
  ],
  // No CANCELADO after stock dispatch (CONTROL_LINEA+) — would lose inventory.
  [OrderStatus.CONTROL_LINEA]: [OrderStatus.EXPORTADO_TRILAY],
  [OrderStatus.EXPORTADO_TRILAY]: [],
  [OrderStatus.CANCELADO]: [],
};

/** Calendar day bounds in Argentina (no DST). Avoids UTC date-only pitfalls. */
const AR_OFFSET = '-03:00';

function parseDayStart(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const d = new Date(isoDate);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(`${isoDate}T00:00:00.000${AR_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseDayEnd(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const d = new Date(isoDate);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(`${isoDate}T23:59:59.999${AR_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const itemInclude = {
  supply: true,
  pickLocationShelf: true,
  rolls: { orderBy: { rollIndex: 'asc' as const } },
  allocations: {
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
    orderBy: [
      { pickWarehouseSort: 'asc' as const },
      { pickZoneSort: 'asc' as const },
      { pickAisleSort: 'asc' as const },
      { pickUnitSort: 'asc' as const },
      { pickShelfSort: 'asc' as const },
    ],
  },
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locationsService: LocationsService,
  ) {}

  findAll(filters?: {
    q?: string;
    status?: OrderStatus;
    lineId?: string;
    from?: string;
    to?: string;
  }) {
    const q = filters?.q?.trim();
    const where: Prisma.OrderWhereInput = {};

    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.lineId) {
      where.lineId = filters.lineId;
    }
    if (filters?.from || filters?.to) {
      where.createdAt = {};
      if (filters.from) {
        const from = parseDayStart(filters.from);
        if (from) where.createdAt.gte = from;
      }
      if (filters.to) {
        const to = parseDayEnd(filters.to);
        if (to) where.createdAt.lte = to;
      }
    }
    if (q) {
      where.OR = [
        { id: { contains: q, mode: 'insensitive' } },
        { line: { name: { contains: q, mode: 'insensitive' } } },
        {
          items: {
            some: {
              supply: {
                OR: [
                  { sku: { contains: q, mode: 'insensitive' } },
                  { name: { contains: q, mode: 'insensitive' } },
                ],
              },
            },
          },
        },
        {
          createdBy: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    return this.prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        line: true,
        createdBy: { select: { id: true, name: true, email: true } },
        _count: { select: { items: true } },
      },
      take: 200,
    });
  }

  async findOne(id: string) {
    await this.backfillAllocations(id);

    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        line: true,
        createdBy: { select: { id: true, name: true, email: true } },
        items: {
          include: itemInclude,
          orderBy: [
            { pickWarehouseSort: 'asc' },
            { pickZoneSort: 'asc' },
            { pickAisleSort: 'asc' },
            { pickUnitSort: 'asc' },
            { pickShelfSort: 'asc' },
          ],
        },
      },
    });
    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    const availableBySupply = await this.loadAvailableLocations(
      order.items.map((i) => i.supplyId),
    );

    return {
      ...order,
      items: order.items.map((item) => ({
        ...item,
        allocations: item.allocations.map((a) => ({
          id: a.id,
          locationShelfId: a.locationShelfId,
          fullCode: a.locationShelf.fullCode,
          quantity: Number(a.quantity),
          storageUnitId: a.locationShelf.storageUnitId,
          zoneLevelId: a.locationShelf.storageUnit.aisle.zoneLevelId,
        })),
        availableLocations: availableBySupply.get(item.supplyId) ?? [],
      })),
    };
  }

  private async backfillAllocations(orderId: string) {
    const items = await this.prisma.orderItem.findMany({
      where: {
        orderId,
        pickLocationShelfId: { not: null },
        allocations: { none: {} },
      },
    });
    for (const item of items) {
      if (!item.pickLocationShelfId) continue;
      await this.prisma.orderItemAllocation.create({
        data: {
          orderItemId: item.id,
          locationShelfId: item.pickLocationShelfId,
          quantity: item.deliveredQuantity ?? item.requestedQuantity,
          pickWarehouseSort: item.pickWarehouseSort,
          pickZoneSort: item.pickZoneSort,
          pickAisleSort: item.pickAisleSort,
          pickUnitSort: item.pickUnitSort,
          pickShelfSort: item.pickShelfSort,
        },
      });
    }
  }

  private async loadAvailableLocations(supplyIds: string[]) {
    const unique = [...new Set(supplyIds)];
    const map = new Map<
      string,
      Array<{
        locationShelfId: string;
        fullCode: string;
        quantity: number;
        lotNumber: string;
        storageUnitId: string;
        storageUnitCode: string;
        zoneLevelId: string;
        zoneCode: string;
      }>
    >();
    if (!unique.length) return map;

    const rows = await this.prisma.locationInventory.findMany({
      where: { supplyId: { in: unique }, quantity: { gt: 0 } },
      include: {
        locationShelf: {
          include: {
            storageUnit: {
              include: { aisle: { include: { zoneLevel: true } } },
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
    });

    for (const row of rows) {
      const list = map.get(row.supplyId) ?? [];
      list.push({
        locationShelfId: row.locationShelfId,
        fullCode: row.locationShelf.fullCode,
        quantity: Number(row.quantity),
        lotNumber: row.lotNumber,
        storageUnitId: row.locationShelf.storageUnitId,
        storageUnitCode: row.locationShelf.storageUnit.code,
        zoneLevelId: row.locationShelf.storageUnit.aisle.zoneLevelId,
        zoneCode: row.locationShelf.storageUnit.aisle.zoneLevel.code,
      });
      map.set(row.supplyId, list);
    }
    return map;
  }

  /**
   * Floor maps for picking: stock locations + allocated pick racks.
   */
  async getOrderMaps(orderId: string) {
    const order = await this.findOne(orderId);
    const stockUnitIds = new Set<string>();
    const pickUnitIds = new Set<string>();
    const zoneIds = new Set<string>();
    const unitSkus = new Map<string, Set<string>>();

    for (const item of order.items) {
      for (const loc of item.availableLocations) {
        zoneIds.add(loc.zoneLevelId);
        stockUnitIds.add(loc.storageUnitId);
        const skus = unitSkus.get(loc.storageUnitId) ?? new Set();
        skus.add(item.supply.sku);
        unitSkus.set(loc.storageUnitId, skus);
      }
      for (const a of item.allocations) {
        zoneIds.add(a.zoneLevelId);
        pickUnitIds.add(a.storageUnitId);
        const skus = unitSkus.get(a.storageUnitId) ?? new Set();
        skus.add(item.supply.sku);
        unitSkus.set(a.storageUnitId, skus);
      }
    }

    const floors = [];
    for (const zoneLevelId of zoneIds) {
      const map = await this.locationsService.getFloorMap(zoneLevelId);
      const floorStock = map.racks
        .filter((r) => stockUnitIds.has(r.id))
        .map((r) => r.id);
      const floorPick = map.racks
        .filter((r) => pickUnitIds.has(r.id))
        .map((r) => r.id);
      const skus: Record<string, string[]> = {};
      for (const rack of map.racks) {
        const set = unitSkus.get(rack.id);
        if (set?.size) skus[rack.id] = [...set];
      }
      floors.push({
        map,
        stockUnitIds: floorStock,
        pickUnitIds: floorPick,
        unitSkus: skus,
      });
    }

    floors.sort((a, b) =>
      `${a.map.warehouseCode}-${a.map.zoneCode}`.localeCompare(
        `${b.map.warehouseCode}-${b.map.zoneCode}`,
      ),
    );

    return { orderId, floors };
  }

  /**
   * Creates an order from a production line BOM.
   * Snapshots pick location + allocation from supply default shelf / first inventory hit.
   */
  async createFromLine(params: {
    lineId: string;
    createdByUserId: string;
    multiplier?: number;
    isPartial?: boolean;
    items?: Array<{ supplyId: string; quantity: number }>;
  }) {
    const hasCustomItems = Array.isArray(params.items) && params.items.length > 0;
    const line = await this.prisma.line.findUnique({
      where: { id: params.lineId },
      include: {
        bomItems: { include: { supply: true } },
      },
    });
    if (!line) {
      throw new NotFoundException(`Line ${params.lineId} not found`);
    }
    if (!hasCustomItems && !line.bomItems.length) {
      throw new BadRequestException(`Line ${line.name} has no BOM items`);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: params.createdByUserId },
    });
    if (!user) {
      throw new NotFoundException(`User ${params.createdByUserId} not found`);
    }

    const multiplier = params.multiplier ?? 1;
    if (!hasCustomItems && multiplier <= 0) {
      throw new BadRequestException('multiplier must be > 0');
    }

    let itemsToCreate: Array<{
      supplyId: string;
      requested: Decimal;
      defaultLocationShelfId: string | null;
      isVariable: boolean;
    }> = [];

    if (hasCustomItems) {
      const supplyIds = [...new Set(params.items!.map((i) => i.supplyId))];
      const supplies = await this.prisma.supply.findMany({
        where: { id: { in: supplyIds } },
        select: { id: true, defaultLocationShelfId: true, isVariable: true },
      });
      const supplyMap = new Map(supplies.map((s) => [s.id, s]));
      for (const row of params.items!) {
        const supply = supplyMap.get(row.supplyId);
        if (!supply) {
          throw new NotFoundException(`Supply ${row.supplyId} not found`);
        }
        if (!(row.quantity > 0)) {
          throw new BadRequestException('quantity must be > 0');
        }
        itemsToCreate.push({
          supplyId: row.supplyId,
          requested: new Decimal(row.quantity),
          defaultLocationShelfId: supply.defaultLocationShelfId,
          isVariable: supply.isVariable,
        });
      }
    } else {
      itemsToCreate = line.bomItems.map((bom) => ({
        supplyId: bom.supplyId,
        requested: new Decimal(bom.baseQuantity).mul(multiplier),
        defaultLocationShelfId: bom.supply.defaultLocationShelfId,
        isVariable: bom.supply.isVariable,
      }));
    }

    const orderId = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          lineId: line.id,
          createdByUserId: user.id,
          status: OrderStatus.CREADO,
          isPartial: params.isPartial ?? false,
        },
      });

      for (const entry of itemsToCreate) {
        const requested = entry.requested;
        const pick = await this.resolvePickShelf(
          tx,
          entry.supplyId,
          entry.defaultLocationShelfId,
        );

        const item = await tx.orderItem.create({
          data: {
            orderId: order.id,
            supplyId: entry.supplyId,
            requestedQuantity: requested,
            pickLocationShelfId: pick?.id ?? null,
            pickWarehouseSort: pick?.warehouseSort ?? 9999,
            pickZoneSort: pick?.zoneSort ?? 9999,
            pickAisleSort: pick?.aisleSort ?? 9999,
            pickUnitSort: pick?.unitSort ?? 9999,
            pickShelfSort: pick?.shelfSort ?? 9999,
          },
        });

        if (pick) {
          const onHand = await tx.locationInventory.aggregate({
            where: { supplyId: entry.supplyId, locationShelfId: pick.id },
            _sum: { quantity: true },
          });
          const available = new Decimal(onHand._sum.quantity ?? 0);
          const allocQty = Decimal.min(requested, available);
          if (allocQty.gt(0)) {
            await tx.orderItemAllocation.create({
              data: {
                orderItemId: item.id,
                locationShelfId: pick.id,
                quantity: allocQty,
                pickWarehouseSort: pick.warehouseSort,
                pickZoneSort: pick.zoneSort,
                pickAisleSort: pick.aisleSort,
                pickUnitSort: pick.unitSort,
                pickShelfSort: pick.shelfSort,
              },
            });
          }
        }

        if (entry.isVariable) {
          await tx.orderItemRoll.create({
            data: {
              orderItemId: item.id,
              rollIndex: 1,
              requestedVal: requested,
            },
          });
        }
      }

      return order.id;
    });

    return this.findOne(orderId);
  }

  private async resolvePickShelf(
    tx: Prisma.TransactionClient,
    supplyId: string,
    defaultShelfId: string | null,
  ) {
    if (defaultShelfId) {
      const shelf = await tx.locationShelf.findUnique({
        where: { id: defaultShelfId },
      });
      if (shelf) return shelf;
    }

    const inv = await tx.locationInventory.findFirst({
      where: { supplyId, quantity: { gt: 0 } },
      include: { locationShelf: true },
      orderBy: [
        { locationShelf: { warehouseSort: 'asc' } },
        { locationShelf: { zoneSort: 'asc' } },
        { locationShelf: { aisleSort: 'asc' } },
        { locationShelf: { unitSort: 'asc' } },
        { locationShelf: { shelfSort: 'asc' } },
      ],
    });
    return inv?.locationShelf ?? null;
  }

  /**
   * Flattened pick stops ordered by warehouse walking keys.
   * complete=false when any item's allocations do not cover delivered/requested qty.
   */
  async getPickingRoute(orderId: string) {
    await this.backfillAllocations(orderId);

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        line: true,
        items: {
          include: {
            supply: true,
            allocations: {
              include: {
                locationShelf: {
                  include: {
                    storageUnit: {
                      include: { aisle: { include: { zoneLevel: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    const missingItemIds = order.items
      .filter((item) => {
        const need = new Decimal(
          item.deliveredQuantity ?? item.requestedQuantity,
        );
        if (need.lte(0)) return false;
        const allocated = item.allocations.reduce(
          (s, a) => s.add(a.quantity),
          new Decimal(0),
        );
        return allocated.lt(need);
      })
      .map((item) => item.id);
    const complete = missingItemIds.length === 0;

    type RawStop = {
      orderItemId: string;
      sku: string;
      name: string;
      unit: string;
      fullCode: string;
      quantity: number;
      storageUnitId: string;
      storageUnitCode: string;
      zoneLevelId: string;
      zoneCode: string;
      unitMapX: number | null;
      unitMapY: number | null;
      entranceX: number | null;
      entranceY: number | null;
      pickWarehouseSort: number;
      pickZoneSort: number;
      pickAisleSort: number;
      pickUnitSort: number;
      pickShelfSort: number;
    };

    const raw: RawStop[] = [];
    if (complete) {
      for (const item of order.items) {
        for (const a of item.allocations) {
          const qty = Number(a.quantity);
          if (qty <= 0) continue;
          const shelf = a.locationShelf;
          const unit = shelf.storageUnit;
          const zone = unit.aisle.zoneLevel;
          raw.push({
            orderItemId: item.id,
            sku: item.supply.sku,
            name: item.supply.name,
            unit: item.supply.unit,
            fullCode: shelf.fullCode,
            quantity: qty,
            storageUnitId: shelf.storageUnitId,
            storageUnitCode: unit.code,
            zoneLevelId: zone.id,
            zoneCode: zone.code,
            unitMapX: unit.mapX,
            unitMapY: unit.mapY,
            entranceX: zone.entranceX,
            entranceY: zone.entranceY,
            pickWarehouseSort: a.pickWarehouseSort,
            pickZoneSort: a.pickZoneSort,
            pickAisleSort: a.pickAisleSort,
            pickUnitSort: a.pickUnitSort,
            pickShelfSort: a.pickShelfSort,
          });
        }
      }

      const distFromEntrance = (s: RawStop) => {
        if (
          s.entranceX == null ||
          s.entranceY == null ||
          s.unitMapX == null ||
          s.unitMapY == null
        ) {
          return null;
        }
        return Math.hypot(s.unitMapX - s.entranceX, s.unitMapY - s.entranceY);
      };

      raw.sort((a, b) => {
        if (a.pickWarehouseSort !== b.pickWarehouseSort) {
          return a.pickWarehouseSort - b.pickWarehouseSort;
        }
        if (a.pickZoneSort !== b.pickZoneSort) {
          return a.pickZoneSort - b.pickZoneSort;
        }
        // Same floor: prefer distance from entrance when placed.
        if (a.zoneLevelId === b.zoneLevelId) {
          const da = distFromEntrance(a);
          const db = distFromEntrance(b);
          if (da != null && db != null && da !== db) {
            return da - db;
          }
        }
        if (a.pickAisleSort !== b.pickAisleSort) {
          return a.pickAisleSort - b.pickAisleSort;
        }
        if (a.pickUnitSort !== b.pickUnitSort) {
          return a.pickUnitSort - b.pickUnitSort;
        }
        if (a.pickShelfSort !== b.pickShelfSort) {
          return a.pickShelfSort - b.pickShelfSort;
        }
        return a.sku.localeCompare(b.sku);
      });
    }

    return {
      orderId: order.id,
      status: order.status,
      line: order.line.name,
      complete,
      missingItemIds,
      stops: raw.map((s, index) => ({
        sequence: index + 1,
        orderItemId: s.orderItemId,
        sku: s.sku,
        name: s.name,
        unit: s.unit,
        fullCode: s.fullCode,
        quantity: s.quantity,
        storageUnitId: s.storageUnitId,
        storageUnitCode: s.storageUnitCode,
        zoneLevelId: s.zoneLevelId,
        zoneCode: s.zoneCode,
      })),
    };
  }

  private assertTransitionRole(
    role: string | undefined,
    current: OrderStatus,
    nextStatus: OrderStatus,
  ) {
    if (!role || role === 'ADMIN') return;
    const ok =
      (role === 'ARMADOR' &&
        ((current === OrderStatus.CREADO &&
          nextStatus === OrderStatus.EN_ARMADO) ||
          (current === OrderStatus.EN_ARMADO &&
            nextStatus === OrderStatus.REVISION_DEPOSITO) ||
          nextStatus === OrderStatus.CANCELADO)) ||
      (role === 'VALIDADOR' &&
        ((current === OrderStatus.REVISION_DEPOSITO &&
          nextStatus === OrderStatus.CONTROL_LINEA) ||
          (current === OrderStatus.CONTROL_LINEA &&
            nextStatus === OrderStatus.EXPORTADO_TRILAY) ||
          nextStatus === OrderStatus.CANCELADO)) ||
      (role === 'EXPORTADOR' &&
        current === OrderStatus.CONTROL_LINEA &&
        nextStatus === OrderStatus.EXPORTADO_TRILAY);
    if (!ok) {
      throw new BadRequestException(
        `Rol ${role} no puede pasar de ${current} a ${nextStatus}`,
      );
    }
  }

  async transition(
    orderId: string,
    nextStatus: OrderStatus,
    role?: string,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, startedArmadoAt: true },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }
    const current = order.status as OrderStatus;
    if (current === nextStatus) {
      return this.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { line: true },
      });
    }
    const allowed = ALLOWED_TRANSITIONS[current] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Cannot transition from ${current} to ${nextStatus}`,
      );
    }
    this.assertTransitionRole(role, current, nextStatus);

    if (
      current === OrderStatus.REVISION_DEPOSITO &&
      nextStatus === OrderStatus.CONTROL_LINEA
    ) {
      await this.prisma.$transaction(async (tx) => {
        await this.dispatchStockInTx(tx, orderId);
        const moved = await tx.order.updateMany({
          where: { id: orderId, status: OrderStatus.REVISION_DEPOSITO },
          data: { status: OrderStatus.CONTROL_LINEA },
        });
        if (moved.count !== 1) {
          throw new BadRequestException(
            'El pedido ya no está en revisión depósito (conflicto de concurrencia)',
          );
        }
      });
      return this.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { line: true },
      });
    }

    const moved = await this.prisma.order.updateMany({
      where: { id: orderId, status: current },
      data: {
        status: nextStatus,
        ...(nextStatus === OrderStatus.EN_ARMADO && !order.startedArmadoAt
          ? { startedArmadoAt: new Date() }
          : {}),
      },
    });
    if (moved.count !== 1) {
      throw new BadRequestException(
        'Estado del pedido cambió en paralelo; reintentá',
      );
    }

    return this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { line: true },
    });
  }

  /**
   * Decrements stock per allocation (scaled to depot/delivered total).
   * Must run inside a transaction; locks the order row and is idempotent.
   */
  private async dispatchStockInTx(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    await tx.$executeRaw`
      SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE
    `;

    const already = await tx.inventoryTransaction.findFirst({
      where: { orderId, type: InventoryTxType.DISPATCH_LINEA },
      select: { id: true },
    });
    if (already) return;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            supply: true,
            allocations: true,
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    for (const item of order.items) {
      const target = new Decimal(
        item.depotReviewQuantity ??
          item.deliveredQuantity ??
          item.requestedQuantity,
      );
      if (target.lte(0)) continue;

      let lines: Array<{ locationShelfId: string; quantity: Decimal }> = [];

      if (item.allocations.length) {
        const allocSum = item.allocations.reduce(
          (s, a) => s.add(a.quantity),
          new Decimal(0),
        );
        const factor = allocSum.gt(0) ? target.div(allocSum) : new Decimal(0);
        lines = item.allocations.map((a) => ({
          locationShelfId: a.locationShelfId,
          quantity: new Decimal(a.quantity).mul(factor),
        }));
      } else if (item.pickLocationShelfId) {
        lines = [
          {
            locationShelfId: item.pickLocationShelfId,
            quantity: target,
          },
        ];
      }

      if (!lines.length) {
        throw new BadRequestException(
          `Ítem ${item.supply.sku} no tiene ubicación de picking para despachar`,
        );
      }

      for (const line of lines) {
        if (line.quantity.lte(0)) continue;

        const invRows = await tx.locationInventory.findMany({
          where: {
            supplyId: item.supplyId,
            locationShelfId: line.locationShelfId,
          },
          orderBy: { quantity: 'desc' },
        });

        let remaining = line.quantity;
        let lotNumber = item.supply.defaultLot ?? '';
        for (const inv of invRows) {
          if (remaining.lte(0)) break;
          const take = Decimal.min(inv.quantity, remaining);
          if (take.lte(0)) continue;
          const updated = await tx.locationInventory.updateMany({
            where: { id: inv.id, quantity: { gte: take } },
            data: { quantity: { decrement: take } },
          });
          if (updated.count !== 1) {
            const shelf = await tx.locationShelf.findUnique({
              where: { id: line.locationShelfId },
              select: { fullCode: true },
            });
            throw new BadRequestException(
              `Stock insuficiente de ${item.supply.sku} en ${shelf?.fullCode ?? line.locationShelfId}`,
            );
          }
          lotNumber = inv.lotNumber || lotNumber;
          remaining = remaining.sub(take);
        }

        if (remaining.gt(0)) {
          const shelf = await tx.locationShelf.findUnique({
            where: { id: line.locationShelfId },
            select: { fullCode: true },
          });
          throw new BadRequestException(
            `Stock insuficiente de ${item.supply.sku} en ${shelf?.fullCode ?? line.locationShelfId}: faltan ${Number(remaining)}`,
          );
        }

        await tx.inventoryTransaction.create({
          data: {
            type: InventoryTxType.DISPATCH_LINEA,
            supplyId: item.supplyId,
            fromLocationShelfId: line.locationShelfId,
            quantity: line.quantity,
            lotNumber,
            orderId: order.id,
            userId: order.createdByUserId,
          },
        });
      }
    }
  }

  async updateArmado(
    orderId: string,
    items: Array<{
      orderItemId: string;
      deliveredQuantity?: number;
      pickLocationShelfId?: string;
      allocations?: Array<{ locationShelfId: string; quantity: number }>;
      rolls?: Array<{ rollIndex: number; armadoVal: number }>;
    }>,
  ) {
    const order = await this.findOne(orderId);
    if (
      order.status !== OrderStatus.EN_ARMADO &&
      order.status !== OrderStatus.CREADO
    ) {
      throw new BadRequestException(
        `Armado solo en CREADO/EN_ARMADO (actual=${order.status})`,
      );
    }

    if (order.status === OrderStatus.CREADO) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.EN_ARMADO,
          startedArmadoAt: order.startedArmadoAt ?? new Date(),
        },
      });
    }

    for (const patch of items) {
      const item = order.items.find((i) => i.id === patch.orderItemId);
      if (!item) {
        throw new BadRequestException(
          `Item ${patch.orderItemId} no pertenece al pedido`,
        );
      }

      if (patch.allocations) {
        await this.replaceAllocations(item.id, patch.allocations);
      } else if (patch.pickLocationShelfId) {
        const qty =
          patch.deliveredQuantity ??
          Number(item.deliveredQuantity ?? item.requestedQuantity);
        await this.replaceAllocations(item.id, [
          { locationShelfId: patch.pickLocationShelfId, quantity: qty },
        ]);
      }

      if (item.supply.isVariable && patch.rolls?.length) {
        let total = new Decimal(0);
        for (const roll of patch.rolls) {
          await this.prisma.orderItemRoll.upsert({
            where: {
              orderItemId_rollIndex: {
                orderItemId: item.id,
                rollIndex: roll.rollIndex,
              },
            },
            update: { armadoVal: roll.armadoVal },
            create: {
              orderItemId: item.id,
              rollIndex: roll.rollIndex,
              requestedVal: roll.armadoVal,
              armadoVal: roll.armadoVal,
            },
          });
          total = total.add(roll.armadoVal);
        }
        const allocRows =
          patch.allocations ??
          (
            await this.prisma.orderItemAllocation.findMany({
              where: { orderItemId: item.id },
            })
          ).map((a) => ({
            locationShelfId: a.locationShelfId,
            quantity: a.quantity,
          }));
        if (allocRows.length) {
          await this.assertStockAvailable(
            item.supplyId,
            item.supply.sku,
            this.scaleAllocationsToTarget(allocRows, total),
          );
        }
        await this.prisma.orderItem.update({
          where: { id: item.id },
          data: { deliveredQuantity: total },
        });
      } else if (patch.deliveredQuantity != null) {
        await this.prisma.orderItem.update({
          where: { id: item.id },
          data: { deliveredQuantity: patch.deliveredQuantity },
        });
        if (!patch.allocations && !patch.pickLocationShelfId) {
          const existing = await this.prisma.orderItemAllocation.findMany({
            where: { orderItemId: item.id },
          });
          if (existing.length === 1) {
            await this.assertStockAvailable(item.supplyId, item.supply.sku, [
              {
                locationShelfId: existing[0].locationShelfId,
                quantity: patch.deliveredQuantity,
              },
            ]);
            await this.prisma.orderItemAllocation.update({
              where: { id: existing[0].id },
              data: { quantity: patch.deliveredQuantity },
            });
          }
        }
      }
    }

    return this.findOne(orderId);
  }

  /** Scale allocation rows so their sum equals `target`. */
  private scaleAllocationsToTarget(
    allocations: Array<{ locationShelfId: string; quantity: Decimal | number }>,
    target: Decimal,
  ): Array<{ locationShelfId: string; quantity: number }> {
    const allocSum = allocations.reduce(
      (s, a) => s.add(a.quantity),
      new Decimal(0),
    );
    if (allocSum.lte(0) || target.lte(0)) return [];
    const factor = target.div(allocSum);
    return allocations.map((a) => ({
      locationShelfId: a.locationShelfId,
      quantity: Number(new Decimal(a.quantity).mul(factor)),
    }));
  }

  /**
   * Ensures each shelf has enough on-hand stock for the supply.
   * Quantities for the same shelf are summed before comparing.
   */
  private async assertStockAvailable(
    supplyId: string,
    sku: string,
    allocations: Array<{ locationShelfId: string; quantity: number }>,
  ) {
    const neededByShelf = new Map<string, number>();
    for (const row of allocations) {
      if (!(row.quantity > 0)) continue;
      neededByShelf.set(
        row.locationShelfId,
        (neededByShelf.get(row.locationShelfId) ?? 0) + row.quantity,
      );
    }
    if (!neededByShelf.size) return;

    const shelfIds = [...neededByShelf.keys()];
    const [shelves, invRows] = await Promise.all([
      this.prisma.locationShelf.findMany({
        where: { id: { in: shelfIds } },
        select: { id: true, fullCode: true },
      }),
      this.prisma.locationInventory.findMany({
        where: { supplyId, locationShelfId: { in: shelfIds } },
        select: { locationShelfId: true, quantity: true },
      }),
    ]);

    const codeByShelf = new Map(shelves.map((s) => [s.id, s.fullCode]));
    const availableByShelf = new Map<string, Decimal>();
    for (const row of invRows) {
      const prev = availableByShelf.get(row.locationShelfId) ?? new Decimal(0);
      availableByShelf.set(row.locationShelfId, prev.add(row.quantity));
    }

    for (const [shelfId, needed] of neededByShelf) {
      const available = availableByShelf.get(shelfId) ?? new Decimal(0);
      if (available.lt(needed)) {
        const code = codeByShelf.get(shelfId) ?? shelfId;
        throw new BadRequestException(
          `Stock insuficiente de ${sku} en ${code}: pedís ${needed}, hay ${Number(available)}`,
        );
      }
    }
  }

  private async replaceAllocations(
    orderItemId: string,
    allocations: Array<{ locationShelfId: string; quantity: number }>,
  ) {
    const cleaned = allocations.filter((a) => a.quantity > 0);
    if (!cleaned.length) {
      throw new BadRequestException('Debe haber al menos una ubicación de picking');
    }

    const item = await this.prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: { supply: { select: { sku: true } } },
    });
    if (!item) {
      throw new BadRequestException(`Ítem ${orderItemId} no encontrado`);
    }

    const shelves = await this.prisma.locationShelf.findMany({
      where: { id: { in: cleaned.map((a) => a.locationShelfId) } },
    });
    if (shelves.length !== new Set(cleaned.map((a) => a.locationShelfId)).size) {
      throw new BadRequestException('Ubicación de picking inválida');
    }

    await this.assertStockAvailable(item.supplyId, item.supply.sku, cleaned);

    const shelfMap = new Map(shelves.map((s) => [s.id, s]));

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItemAllocation.deleteMany({ where: { orderItemId } });

      let primary = shelves[0];
      for (const row of cleaned) {
        const shelf = shelfMap.get(row.locationShelfId)!;
        await tx.orderItemAllocation.create({
          data: {
            orderItemId,
            locationShelfId: shelf.id,
            quantity: row.quantity,
            pickWarehouseSort: shelf.warehouseSort,
            pickZoneSort: shelf.zoneSort,
            pickAisleSort: shelf.aisleSort,
            pickUnitSort: shelf.unitSort,
            pickShelfSort: shelf.shelfSort,
          },
        });
        if (
          shelf.warehouseSort < primary.warehouseSort ||
          (shelf.warehouseSort === primary.warehouseSort &&
            shelf.zoneSort < primary.zoneSort) ||
          (shelf.warehouseSort === primary.warehouseSort &&
            shelf.zoneSort === primary.zoneSort &&
            shelf.aisleSort < primary.aisleSort)
        ) {
          primary = shelf;
        }
      }

      await tx.orderItem.update({
        where: { id: orderItemId },
        data: {
          pickLocationShelfId: primary.id,
          pickWarehouseSort: primary.warehouseSort,
          pickZoneSort: primary.zoneSort,
          pickAisleSort: primary.aisleSort,
          pickUnitSort: primary.unitSort,
          pickShelfSort: primary.shelfSort,
          deliveredQuantity: cleaned.reduce((s, a) => s + a.quantity, 0),
        },
      });
    });
  }

  async updateDepotReview(
    orderId: string,
    items: Array<{
      orderItemId: string;
      depotReviewQuantity?: number;
      rolls?: Array<{ rollIndex: number; depotReviewVal: number }>;
    }>,
  ) {
    const order = await this.findOne(orderId);
    if (order.status !== OrderStatus.REVISION_DEPOSITO) {
      throw new BadRequestException(
        `Revisión depósito solo en REVISION_DEPOSITO (actual=${order.status})`,
      );
    }

    for (const patch of items) {
      const item = order.items.find((i) => i.id === patch.orderItemId);
      if (!item) continue;

      if (item.supply.isVariable && patch.rolls?.length) {
        let total = new Decimal(0);
        for (const roll of patch.rolls) {
          await this.prisma.orderItemRoll.update({
            where: {
              orderItemId_rollIndex: {
                orderItemId: item.id,
                rollIndex: roll.rollIndex,
              },
            },
            data: { depotReviewVal: roll.depotReviewVal },
          });
          total = total.add(roll.depotReviewVal);
        }
        if (item.allocations.length) {
          await this.assertStockAvailable(
            item.supplyId,
            item.supply.sku,
            this.scaleAllocationsToTarget(item.allocations, total),
          );
        }
        await this.prisma.orderItem.update({
          where: { id: item.id },
          data: { depotReviewQuantity: total },
        });
      } else if (patch.depotReviewQuantity != null) {
        if (item.allocations.length) {
          await this.assertStockAvailable(
            item.supplyId,
            item.supply.sku,
            this.scaleAllocationsToTarget(
              item.allocations,
              new Decimal(patch.depotReviewQuantity),
            ),
          );
        }
        await this.prisma.orderItem.update({
          where: { id: item.id },
          data: { depotReviewQuantity: patch.depotReviewQuantity },
        });
      }
    }

    return this.findOne(orderId);
  }

  async updateLineControl(
    orderId: string,
    items: Array<{
      orderItemId: string;
      finalLineControlQuantity?: number;
      qualityStatus?: QualityStatus;
      observations?: string;
      rolls?: Array<{ rollIndex: number; lineControlVal: number }>;
    }>,
  ) {
    const order = await this.findOne(orderId);
    if (order.status !== OrderStatus.CONTROL_LINEA) {
      throw new BadRequestException(
        `Control línea solo en CONTROL_LINEA (actual=${order.status})`,
      );
    }

    for (const patch of items) {
      const item = order.items.find((i) => i.id === patch.orderItemId);
      if (!item) continue;

      if (item.supply.isVariable && patch.rolls?.length) {
        let total = new Decimal(0);
        for (const roll of patch.rolls) {
          await this.prisma.orderItemRoll.update({
            where: {
              orderItemId_rollIndex: {
                orderItemId: item.id,
                rollIndex: roll.rollIndex,
              },
            },
            data: { lineControlVal: roll.lineControlVal },
          });
          total = total.add(roll.lineControlVal);
        }
        await this.prisma.orderItem.update({
          where: { id: item.id },
          data: {
            finalLineControlQuantity: total,
            qualityStatus: patch.qualityStatus,
            observations: patch.observations,
          },
        });
      } else {
        await this.prisma.orderItem.update({
          where: { id: item.id },
          data: {
            finalLineControlQuantity: patch.finalLineControlQuantity,
            qualityStatus: patch.qualityStatus,
            observations: patch.observations,
          },
        });
      }
    }

    return this.findOne(orderId);
  }

  async resolveUserId(hint?: string) {
    if (hint) {
      const byId = await this.prisma.user.findUnique({ where: { id: hint } });
      if (byId) return byId.id;
      const byEmail = await this.prisma.user.findUnique({
        where: { email: hint },
      });
      if (byEmail) return byEmail.id;
    }
    const admin = await this.prisma.user.findFirst({
      where: { role: 'ADMIN', active: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!admin) {
      throw new BadRequestException('No hay usuario para asignar el pedido');
    }
    return admin.id;
  }
}
