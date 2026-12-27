export interface LocationHierarchyDto {
  warehouse: string;
  zoneLevel: string;
  aisle: string;
  storageUnit: string;
  shelf: string;
  fullCode: string;
}

export interface InventorySearchHitDto {
  supplyId: string;
  sku: string;
  name: string;
  supplierCode: string | null;
  proveedor?: string | null;
  lotNumber: string | null;
  quantity: number;
  isVariable: boolean;
  location: LocationHierarchyDto;
  zoneLevelId: string;
  storageUnitId: string;
  locationShelfId: string;
}

export interface InventorySearchResponseDto {
  query: string;
  results: InventorySearchHitDto[];
}

export interface WarehouseMapRackDto {
  id: string;
  code: string;
  name: string;
  unitType: 'RACK' | 'CANTILEVER' | 'OTHER';
  aisleId: string;
  aisleCode: string;
  aisleName: string;
  mapX: number | null;
  mapY: number | null;
  mapW: number;
  mapH: number;
  fullCodes: string[];
}

export interface WarehouseMapAisleDto {
  id: string;
  code: string;
  name: string;
  orientation: 'VERTICAL' | 'HORIZONTAL';
  mapX: number | null;
  mapY: number | null;
  mapW: number;
  mapH: number;
}

export interface WarehouseMapDto {
  zoneLevelId: string;
  zoneCode: string;
  zoneName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  mapWidth: number;
  mapHeight: number;
  /** Entrance / exit on the floor plan (null = not placed) */
  entranceX: number | null;
  entranceY: number | null;
  aisles: WarehouseMapAisleDto[];
  racks: WarehouseMapRackDto[];
}

export interface OrderPickLocationDto {
  locationShelfId: string;
  fullCode: string;
  quantity: number;
  lotNumber: string;
  storageUnitId: string;
  storageUnitCode: string;
  zoneLevelId: string;
  zoneCode: string;
}

export interface OrderItemAllocationDto {
  id: string;
  locationShelfId: string;
  fullCode: string;
  quantity: number;
  storageUnitId: string;
  zoneLevelId: string;
}

export interface OrderFloorMapDto {
  map: WarehouseMapDto;
  /** Racks with stock for any SKU in the order */
  stockUnitIds: string[];
  /** Racks selected for picking (allocations) */
  pickUnitIds: string[];
  /** storageUnitId → SKUs present */
  unitSkus: Record<string, string[]>;
}

/** One physical pick visit (one allocation). */
export interface PickingRouteStopDto {
  sequence: number;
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
}

export interface PickingRouteDto {
  orderId: string;
  status: string;
  line: string;
  /** True when every order item has ≥1 allocation with qty > 0 */
  complete: boolean;
  missingItemIds: string[];
  stops: PickingRouteStopDto[];
}
