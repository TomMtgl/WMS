import { Injectable } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';

export type ImportResult = {
  processed: number;
  created: number;
  updated: number;
  errors: string[];
};

export type SupplyImportRow = {
  sku?: string;
  'cod.trilay'?: string;
  codigo_proveedor?: string;
  'codigo de proveedor'?: string;
  'cod.prov.'?: string;
  nombre: string;
  unidad?: string;
  um?: string;
  descripcion?: string;
  rubro?: string;
  proveedor?: string;
  'cod trilay2'?: string;
  'cod vtx full'?: string;
  responsable?: string;
  costo?: number | string;
  mon?: string;
  'cant x bulto'?: number | string;
  um2?: string;
  'master box'?: string;
  'nombre vtx'?: string;
  'pto 3'?: string;
  condicion?: string;
  clase?: string;
  linea?: string;
  tipo?: string;
  estado?: string;
  ncm?: string;
  variable?: boolean | string;
  lote?: string;
  unidad_trilay?: string;
  factor_conversion_trilay?: number | string;
  almacen?: string;
  nivel_piso?: string;
  'nivel del galpon'?: string;
  'nivel del galpón'?: string;
  pasillo?: string;
  rack?: string;
  nivel_rack?: string;
  activo?: boolean | string;
  quantity?: number | string;
  cantidad?: number | string;
};

export type BomImportRow = {
  linea: string;
  sku: string;
  cantidad_base: number | string;
};

/**
 * Master load in strict order: 01_LINEAS → 02_INSUMOS → 03_BOM
 */
@Injectable()
export class MasterImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
  ) {}

  async importLines(
    rows: Array<{ nombre: string; activo?: boolean | string }>,
  ): Promise<ImportResult> {
    const result = emptyResult();

    for (const row of rows) {
      result.processed += 1;
      const name = String(row.nombre ?? '').trim();
      if (!name) {
        result.errors.push(`Fila ${result.processed}: sin nombre de línea`);
        continue;
      }
      const active = parseActive(row.activo);
      const existing = await this.prisma.line.findUnique({ where: { name } });
      if (existing) {
        await this.prisma.line.update({
          where: { id: existing.id },
          data: { active },
        });
        result.updated += 1;
      } else {
        await this.prisma.line.create({ data: { name, active } });
        result.created += 1;
      }
    }

    return result;
  }

  async importSupplies(rows: SupplyImportRow[]): Promise<ImportResult> {
    const result = emptyResult();

    type CatalogEntry = {
      sku: string;
      supplierCode: string | null;
      name: string;
      unit: string;
      description: string | null;
      isVariable: boolean;
      defaultLot: string | null;
      trilayUnit: string | null;
      trilayConversionFactor: Decimal;
      active: boolean;
      rubro: string | null;
      proveedor: string | null;
      codTrilay2: string | null;
      codVtxFull: string | null;
      responsable: string | null;
      costo: Decimal | null;
      mon: string | null;
      cantXBulto: Decimal | null;
      um2: string | null;
      masterBox: string | null;
      nombreVtx: string | null;
      pto3: string | null;
      condicion: string | null;
      clase: string | null;
      linea: string | null;
      tipo: string | null;
      estado: string | null;
      ncm: string | null;
    };

    const optStr = (v: unknown) => {
      const s = String(v ?? '').trim();
      return s || null;
    };
    const optDec = (v: unknown) => {
      const s = String(v ?? '').replace(',', '.').trim();
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? new Decimal(n) : null;
    };

    const catalogBySku = new Map<string, CatalogEntry>();
    const suppliersByKey = new Map<
      string,
      {
        sku: string;
        proveedor: string;
        codProv: string | null;
        codVtxFull: string | null;
        responsable: string | null;
        costo: Decimal | null;
        mon: string | null;
        cantXBulto: Decimal | null;
        um2: string | null;
        masterBox: string | null;
      }
    >();
    const locatedRows: Array<{
      rowNum: number;
      sku: string;
      name: string;
      unit: string;
      warehouseCode: string;
      zoneCode: string;
      aisleCode: string;
      unitCode: string;
      shelfCode: string;
      row: SupplyImportRow;
    }> = [];

    for (const row of rows) {
      result.processed += 1;
      const sku = String(row['cod.trilay'] ?? row.sku ?? '').trim();
      const name = String(row.nombre ?? '').trim();
      const unit = String(row.um ?? row.unidad ?? '').trim() || 'u';
      if (!sku || !name) {
        result.errors.push(`Fila ${result.processed}: COD.TRILAY y NOMBRE son obligatorios`);
        continue;
      }

      const warehouseCode = String(row.almacen ?? '').trim();
      const zoneCode = String(
        row.nivel_piso ??
          row['nivel del galpon'] ??
          row['nivel del galpón'] ??
          '',
      ).trim();
      const aisleCode = String(row.pasillo ?? '').trim();
      const unitCode = String(row.rack ?? '').trim();
      const shelfCode = String(row.nivel_rack ?? '').trim();

      const hasAnyLoc = Boolean(
        warehouseCode || zoneCode || aisleCode || unitCode || shelfCode,
      );
      const hasFullLoc = Boolean(
        warehouseCode && zoneCode && aisleCode && unitCode && shelfCode,
      );

      if (hasAnyLoc && !hasFullLoc) {
        result.errors.push(
          `Fila ${result.processed} (${sku}): ubicación incompleta (almacen/nivel_piso/pasillo/rack/nivel_rack)`,
        );
        continue;
      }

      if (hasFullLoc) {
        locatedRows.push({
          rowNum: result.processed,
          sku,
          name,
          unit,
          warehouseCode,
          zoneCode,
          aisleCode,
          unitCode,
          shelfCode,
          row,
        });
        continue;
      }

      const estado = optStr(row.estado);
      const active = estado
        ? estado.toUpperCase() === 'VIGENTE'
        : parseActive(row.activo);
      const rubro = optStr(row.rubro);
      const entry: CatalogEntry = {
        sku,
        supplierCode: optStr(
          row['cod.prov.'] ?? row.codigo_proveedor ?? row['codigo de proveedor'],
        ),
        name,
        unit,
        description: optStr(row.descripcion) ?? rubro,
        isVariable: parseBool(row.variable),
        defaultLot: optStr(row.lote),
        trilayUnit: optStr(row.unidad_trilay),
        trilayConversionFactor: parseDecimal(row.factor_conversion_trilay, 1),
        active,
        rubro,
        proveedor: optStr(row.proveedor),
        codTrilay2: optStr(row['cod trilay2']),
        codVtxFull: optStr(row['cod vtx full']),
        responsable: optStr(row.responsable),
        costo: optDec(row.costo),
        mon: optStr(row.mon),
        cantXBulto: optDec(row['cant x bulto']),
        um2: optStr(row.um2),
        masterBox: optStr(row['master box']),
        nombreVtx: optStr(row['nombre vtx']),
        pto3: optStr(row['pto 3']),
        condicion: optStr(row.condicion),
        clase: optStr(row.clase),
        linea: optStr(row.linea),
        tipo: optStr(row.tipo),
        estado,
        ncm: optStr(row.ncm),
      };

      // Collect all suppliers per SKU so multi-supplier rows in Excel are preserved
      const provName = optStr(row.proveedor);
      if (provName) {
        const key = `${sku}::${provName.toUpperCase()}`;
        if (!suppliersByKey.has(key)) {
          suppliersByKey.set(key, {
            sku,
            proveedor: provName,
            codProv: optStr(
              row['cod.prov.'] ??
                row.codigo_proveedor ??
                row['codigo de proveedor'],
            ),
            codVtxFull: optStr(row['cod vtx full']),
            responsable: optStr(row.responsable),
            costo: optDec(row.costo),
            mon: optStr(row.mon),
            cantXBulto: optDec(row['cant x bulto']),
            um2: optStr(row.um2),
            masterBox: optStr(row['master box']),
          });
        }
      }

      // Deduplicate repeated SKUs in the same file, preferring active (VIGENTE) rows
      const prev = catalogBySku.get(sku);
      if (!prev || (!prev.active && entry.active)) {
        catalogBySku.set(sku, entry);
      }
    }

    // Fast batch upsert for catalog-only rows (no physical location yet)
    if (catalogBySku.size > 0) {
      const entries = [...catalogBySku.values()];
      const skus = entries.map((e) => e.sku);
      const existingRows = await this.prisma.supply.findMany({
        where: { sku: { in: skus } },
        select: { id: true, sku: true },
      });
      const existingBySku = new Map(existingRows.map((r) => [r.sku, r.id]));

      const toCreate = entries.filter((e) => !existingBySku.has(e.sku));
      const toUpdate = entries.filter((e) => existingBySku.has(e.sku));

      const CREATE_CHUNK = 500;
      for (let i = 0; i < toCreate.length; i += CREATE_CHUNK) {
        const chunk = toCreate.slice(i, i + CREATE_CHUNK);
        const created = await this.prisma.supply.createMany({
          data: chunk,
          skipDuplicates: true,
        });
        result.created += created.count;
      }

      const UPDATE_BATCH = 20;
      for (let i = 0; i < toUpdate.length; i += UPDATE_BATCH) {
        const batch = toUpdate.slice(i, i + UPDATE_BATCH);
        await Promise.all(
          batch.map((entry) =>
            this.prisma.supply.update({
              where: { id: existingBySku.get(entry.sku)! },
              data: {
                supplierCode: entry.supplierCode,
                name: entry.name,
                unit: entry.unit,
                description: entry.description,
                isVariable: entry.isVariable,
                defaultLot: entry.defaultLot,
                trilayUnit: entry.trilayUnit,
                trilayConversionFactor: entry.trilayConversionFactor,
                active: entry.active,
                rubro: entry.rubro,
                proveedor: entry.proveedor,
                codTrilay2: entry.codTrilay2,
                codVtxFull: entry.codVtxFull,
                responsable: entry.responsable,
                costo: entry.costo,
                mon: entry.mon,
                cantXBulto: entry.cantXBulto,
                um2: entry.um2,
                masterBox: entry.masterBox,
                nombreVtx: entry.nombreVtx,
                pto3: entry.pto3,
                condicion: entry.condicion,
                clase: entry.clase,
                linea: entry.linea,
                tipo: entry.tipo,
                estado: entry.estado,
                ncm: entry.ncm,
              },
            }),
          ),
        );
        result.updated += batch.length;
      }

      // Persist all distinct suppliers per SKU into supply_suppliers
      if (suppliersByKey.size > 0) {
        const allSupplies = await this.prisma.supply.findMany({
          where: { sku: { in: skus } },
          select: { id: true, sku: true },
        });
        const idBySku = new Map(allSupplies.map((s) => [s.sku, s.id]));
        const supplierRows = [...suppliersByKey.values()]
          .map((s) => {
            const supplyId = idBySku.get(s.sku);
            if (!supplyId) return null;
            return {
              supplyId,
              proveedor: s.proveedor,
              codProv: s.codProv,
              codVtxFull: s.codVtxFull,
              responsable: s.responsable,
              costo: s.costo,
              mon: s.mon,
              cantXBulto: s.cantXBulto,
              um2: s.um2,
              masterBox: s.masterBox,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        for (let i = 0; i < supplierRows.length; i += CREATE_CHUNK) {
          await this.prisma.supplySupplier.createMany({
            data: supplierRows.slice(i, i + CREATE_CHUNK),
            skipDuplicates: true,
          });
        }
      }
    }

    // Standard per-row import for rows with full physical location + stock
    for (const item of locatedRows) {
      const {
        rowNum,
        sku,
        name,
        unit,
        warehouseCode,
        zoneCode,
        aisleCode,
        unitCode,
        shelfCode,
        row,
      } = item;
      try {
        const path = await this.locations.ensureLocationPath({
          warehouseCode,
          zoneCode,
          aisleCode,
          unitCode,
          shelfCode,
        });

        const supplierCode =
          String(row.codigo_proveedor ?? row['codigo de proveedor'] ?? '').trim() ||
          null;
        const isVariable = parseBool(row.variable);
        const defaultLot = String(row.lote ?? '').trim() || null;
        const trilayUnit = String(row.unidad_trilay ?? '').trim() || null;
        const factor = parseDecimal(row.factor_conversion_trilay, 1);
        const active = parseActive(row.activo);

        const existing = await this.prisma.supply.findUnique({ where: { sku } });
        const data = {
          supplierCode,
          name,
          unit,
          description: String(row.descripcion ?? '').trim() || null,
          isVariable,
          defaultLot,
          trilayUnit,
          trilayConversionFactor: factor,
          active,
          defaultWarehouseId: path.warehouse.id,
          defaultZoneLevelId: path.zone.id,
          defaultAisleId: path.aisle.id,
          defaultStorageUnitId: path.unit.id,
          defaultLocationShelfId: path.shelf.id,
        };

        const supply = existing
          ? await this.prisma.supply.update({
              where: { id: existing.id },
              data,
            })
          : await this.prisma.supply.create({
              data: { sku, ...data },
            });

        if (existing) result.updated += 1;
        else result.created += 1;

        const qty = parseDecimal(row.quantity ?? row.cantidad, 0);
        const invProveedor = optStr(row.proveedor) ?? '';
        if (qty.gt(0)) {
          await this.prisma.locationInventory.upsert({
            where: {
              supplyId_locationShelfId_lotNumber_proveedor: {
                supplyId: supply.id,
                locationShelfId: path.shelf.id,
                lotNumber: defaultLot ?? '',
                proveedor: invProveedor,
              },
            },
            update: { quantity: qty },
            create: {
              supplyId: supply.id,
              locationShelfId: path.shelf.id,
              lotNumber: defaultLot ?? '',
              proveedor: invProveedor,
              quantity: qty,
            },
          });
        }
      } catch (err) {
        result.errors.push(
          `Fila ${rowNum} (${sku}): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return result;
  }

  async importBom(rows: BomImportRow[]): Promise<ImportResult> {
    const result = emptyResult();

    for (const row of rows) {
      result.processed += 1;
      const lineName = String(row.linea ?? '').trim();
      const sku = String(row.sku ?? '').trim();
      const baseQty = parseDecimal(row.cantidad_base, NaN);

      if (!lineName || !sku || !baseQty.isFinite() || baseQty.lte(0)) {
        result.errors.push(
          `Fila ${result.processed}: linea, sku y cantidad_base > 0 son obligatorios`,
        );
        continue;
      }

      const line = await this.prisma.line.findUnique({ where: { name: lineName } });
      if (!line) {
        result.errors.push(
          `Fila ${result.processed}: línea "${lineName}" no existe (importá 01_LINEAS primero)`,
        );
        continue;
      }

      const supply = await this.prisma.supply.findUnique({ where: { sku } });
      if (!supply) {
        result.errors.push(
          `Fila ${result.processed}: SKU "${sku}" no existe (importá 02_INSUMOS primero)`,
        );
        continue;
      }

      const existing = await this.prisma.bomItem.findUnique({
        where: {
          lineId_supplyId: { lineId: line.id, supplyId: supply.id },
        },
      });

      if (existing) {
        await this.prisma.bomItem.update({
          where: { id: existing.id },
          data: { baseQuantity: baseQty },
        });
        result.updated += 1;
      } else {
        await this.prisma.bomItem.create({
          data: {
            lineId: line.id,
            supplyId: supply.id,
            baseQuantity: baseQty,
          },
        });
        result.created += 1;
      }
    }

    return result;
  }
}

function emptyResult(): ImportResult {
  return { processed: 0, created: 0, updated: 0, errors: [] };
}

function parseActive(value: boolean | string | undefined): boolean {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return true;
  const v = String(value).trim().toLowerCase();
  return !['0', 'false', 'no', 'inactivo'].includes(v);
}

function parseBool(value: boolean | string | undefined): boolean {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return false;
  const v = String(value).trim().toLowerCase();
  return ['1', 'true', 'si', 'sí', 'yes', 'variable'].includes(v);
}

function parseDecimal(
  value: number | string | undefined,
  fallback: number,
): Decimal {
  if (value == null || value === '') return new Decimal(fallback);
  const n = Number(String(value).replace(',', '.'));
  if (Number.isNaN(n)) return new Decimal(fallback);
  return new Decimal(n);
}
