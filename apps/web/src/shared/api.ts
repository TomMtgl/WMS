import type {
  InventorySearchResponseDto,
  OrderFloorMapDto,
  OrderItemAllocationDto,
  OrderPickLocationDto,
  PickingRouteDto,
  WarehouseMapDto,
} from '@wms/shared';
import { OrderStatus, UserRole } from '@wms/shared';

const API_BASE = '/api';
const AUTH_TOKEN_KEY = 'wms_auth_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string) {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function api<T>(
  path: string,
  role: UserRole,
  init?: RequestInit,
): Promise<T> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'x-user-role': role,
      'x-user-email': 'admin@wms.local',
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();

  if (res.status === 401 && !path.startsWith('/auth/')) {
    clearAuthToken();
    window.dispatchEvent(new Event('wms:unauthorized'));
  }

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    if (text) {
      try {
        const body = JSON.parse(text) as { message?: string | string[] };
        message = body.message
          ? Array.isArray(body.message)
            ? body.message.join(', ')
            : body.message
          : text;
      } catch {
        message = text;
      }
    }
    throw new Error(message);
  }

  if (res.status === 204 || text.length === 0) return undefined as T;
  return JSON.parse(text) as T;
}

export function apiGet<T>(path: string, role: UserRole) {
  return api<T>(path, role);
}

export interface AuthUser {
  username: string;
  role: UserRole;
}

export async function loginRequest(username: string, password: string) {
  const data = await api<{ token: string; user: AuthUser }>(
    '/auth/login',
    UserRole.ADMIN,
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
  );
  setAuthToken(data.token);
  return data.user;
}

export async function fetchSessionRequest() {
  return api<{ authenticated: boolean; user?: AuthUser }>(
    '/auth/session',
    UserRole.ADMIN,
  );
}

export function apiPost<T>(path: string, role: UserRole, body?: unknown) {
  return api<T>(path, role, {
    method: 'POST',
    body: body != null ? JSON.stringify(body) : undefined,
  });
}

export function apiPatch<T>(path: string, role: UserRole, body?: unknown) {
  return api<T>(path, role, {
    method: 'PATCH',
    body: body != null ? JSON.stringify(body) : undefined,
  });
}

export function apiDelete<T>(path: string, role: UserRole) {
  return api<T>(path, role, { method: 'DELETE' });
}

export function searchInventory(
  query: string,
  role: UserRole,
  storageUnitId?: string,
) {
  const params = new URLSearchParams({ query });
  if (storageUnitId) params.set('storageUnitId', storageUnitId);
  return apiGet<InventorySearchResponseDto>(
    `/inventory/search?${params.toString()}`,
    role,
  );
}

export function fetchLocationTree(role: UserRole, all = false) {
  return apiGet<LocationTreeNode[]>(
    `/locations/tree${all ? '?all=true' : ''}`,
    role,
  );
}

export function ensureLocation(
  role: UserRole,
  body: Record<string, string | number>,
) {
  return apiPost<{ fullCode: string }>('/locations/ensure', role, body);
}

export function fetchZoneLevels(role: UserRole) {
  return apiGet<ZoneLevelOption[]>('/locations/zones', role);
}

export function fetchFloorMap(role: UserRole, zoneLevelId: string) {
  const params = new URLSearchParams({ zoneLevelId });
  return apiGet<WarehouseMapDto>(`/locations/map?${params.toString()}`, role);
}

export function updateStorageUnitMap(
  role: UserRole,
  storageUnitId: string,
  body: {
    mapX?: number;
    mapY?: number;
    mapW?: number;
    mapH?: number;
    unitType?: 'RACK' | 'CANTILEVER' | 'OTHER';
    aisleId?: string;
    code?: string;
  },
) {
  return apiPatch(`/locations/storage-units/${storageUnitId}/map`, role, body);
}

export function createAisle(
  role: UserRole,
  body: {
    zoneLevelId: string;
    code: string;
    name?: string;
    orientation: 'VERTICAL' | 'HORIZONTAL';
  },
) {
  return apiPost('/locations/aisles', role, body);
}

export function createStorageUnit(
  role: UserRole,
  body: {
    aisleId: string;
    code: string;
    name?: string;
    unitType?: 'RACK' | 'CANTILEVER' | 'OTHER';
  },
) {
  return apiPost<{ id: string }>('/locations/storage-units', role, body);
}

export function updateAisleMap(
  role: UserRole,
  aisleId: string,
  body: {
    mapX?: number;
    mapY?: number;
    mapW?: number;
    mapH?: number;
    orientation?: 'VERTICAL' | 'HORIZONTAL';
    code?: string;
    name?: string;
  },
) {
  return apiPatch(`/locations/aisles/${aisleId}/map`, role, body);
}

export function updateZoneEntrance(
  role: UserRole,
  zoneLevelId: string,
  body: { entranceX: number; entranceY: number },
) {
  return apiPatch<WarehouseMapDto>(
    `/locations/zones/${zoneLevelId}/entrance`,
    role,
    body,
  );
}

export function clearZoneEntrance(role: UserRole, zoneLevelId: string) {
  return apiDelete<WarehouseMapDto>(
    `/locations/zones/${zoneLevelId}/entrance`,
    role,
  );
}

export type ZoneLevelOption = {
  id: string;
  code: string;
  name: string;
  mapWidth: number;
  mapHeight: number;
  warehouse: { id: string; code: string; name: string };
};

export function fetchLines(role: UserRole, all = false) {
  return apiGet<LineDto[]>(`/lines${all ? '?all=true' : ''}`, role);
}

export function createLine(role: UserRole, body: { name: string; active?: boolean }) {
  return apiPost<LineDto>('/lines', role, body);
}

export function updateLine(
  role: UserRole,
  id: string,
  body: { name?: string; active?: boolean },
) {
  return apiPatch<LineDto>(`/lines/${id}`, role, body);
}

export function upsertLineBom(
  role: UserRole,
  lineId: string,
  body: { supplyId: string; baseQuantity: number },
) {
  return apiPost<LineDto>(`/lines/${lineId}/bom`, role, body);
}

export function removeLineBom(
  role: UserRole,
  lineId: string,
  bomItemId: string,
) {
  return apiDelete<LineDto>(`/lines/${lineId}/bom/${bomItemId}`, role);
}

export type OrderListFilters = {
  q?: string;
  status?: OrderStatus | '';
  lineId?: string;
  from?: string;
  to?: string;
};

export function fetchOrders(role: UserRole, filters: OrderListFilters = {}) {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.status) params.set('status', filters.status);
  if (filters.lineId) params.set('lineId', filters.lineId);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  const qs = params.toString();
  return apiGet<OrderListItem[]>(`/orders${qs ? `?${qs}` : ''}`, role);
}

export function fetchOrder(role: UserRole, id: string) {
  return apiGet<OrderDetail>(`/orders/${id}`, role);
}

export function fetchOrderMaps(role: UserRole, id: string) {
  return apiGet<{ orderId: string; floors: OrderFloorMapDto[] }>(
    `/orders/${id}/maps`,
    role,
  );
}

export function fetchPickingRoute(role: UserRole, id: string) {
  return apiGet<PickingRouteDto>(`/orders/${id}/picking-route`, role);
}

export type { PickingRouteDto };

export function createOrder(
  role: UserRole,
  body: {
    lineId: string;
    multiplier?: number;
    items?: Array<{ supplyId: string; quantity: number }>;
  },
) {
  return apiPost<OrderDetail>('/orders', role, body);
}

export function transitionOrder(
  role: UserRole,
  id: string,
  status: OrderStatus,
) {
  return apiPatch(`/orders/${id}/status`, role, { status });
}

export function saveArmado(
  role: UserRole,
  id: string,
  items: Array<{
    orderItemId: string;
    deliveredQuantity?: number;
    pickLocationShelfId?: string;
    allocations?: Array<{ locationShelfId: string; quantity: number }>;
    rolls?: Array<{ rollIndex: number; armadoVal: number }>;
  }>,
) {
  return apiPatch(`/orders/${id}/armado`, role, { items });
}

export function saveDepotReview(
  role: UserRole,
  id: string,
  items: Array<{
    orderItemId: string;
    depotReviewQuantity?: number;
    rolls?: Array<{ rollIndex: number; depotReviewVal: number }>;
  }>,
) {
  return apiPatch(`/orders/${id}/depot-review`, role, { items });
}

export function saveLineControl(
  role: UserRole,
  id: string,
  items: Array<{
    orderItemId: string;
    finalLineControlQuantity?: number;
    qualityStatus?: string;
    observations?: string;
    rolls?: Array<{ rollIndex: number; lineControlVal: number }>;
  }>,
) {
  return apiPatch(`/orders/${id}/line-control`, role, { items });
}

export function importMaster(
  role: UserRole,
  kind: 'lines' | 'supplies' | 'bom',
  rows: unknown[],
) {
  return apiPost<ImportResult>(`/master-import/${kind}`, role, { rows });
}

export function exportTrilay(role: UserRole, orderId: string) {
  return apiPost<TrilayExportPayload>(`/trilay-export/${orderId}`, role);
}

export function fetchSupplies(role: UserRole) {
  return apiGet<SupplyDto[]>('/supplies', role);
}

export function createSupply(
  role: UserRole,
  body: {
    sku: string;
    name: string;
    unit?: string;
    supplierCode?: string;
    isVariable?: boolean;
  },
) {
  return apiPost<SupplyDto>('/supplies', role, body);
}

export function assignSupplyLocation(
  role: UserRole,
  sku: string,
  body: {
    fullCode: string;
    quantity?: number;
    lotNumber?: string;
    proveedor?: string;
    setAsDefault?: boolean;
  },
) {
  return apiPatch<SupplyDto>(
    `/supplies/${encodeURIComponent(sku)}/location`,
    role,
    body,
  );
}

export function removeSupplyLocation(
  role: UserRole,
  sku: string,
  fullCode: string,
  lotNumber?: string,
  proveedor?: string,
) {
  const params = new URLSearchParams({ fullCode });
  if (lotNumber != null) params.set('lotNumber', lotNumber);
  if (proveedor != null) params.set('proveedor', proveedor);
  return apiDelete<SupplyDto>(
    `/supplies/${encodeURIComponent(sku)}/location?${params.toString()}`,
    role,
  );
}

export type LocationTreeNode = {
  id: string;
  code: string;
  name: string;
  zoneLevels: Array<{
    id: string;
    code: string;
    name: string;
    aisles: Array<{
      id: string;
      code: string;
      name: string;
      storageUnits: Array<{
        id: string;
        code: string;
        name: string;
        shelves: Array<{
          id: string;
          code: string;
          fullCode: string;
          active: boolean;
        }>;
      }>;
    }>;
  }>;
};

export type LineDto = {
  id: string;
  name: string;
  active: boolean;
  bomItems: Array<{
    id: string;
    baseQuantity: string;
    supply: {
      id: string;
      sku: string;
      name: string;
      unit: string;
      isVariable: boolean;
    };
  }>;
};

export type OrderListItem = {
  id: string;
  status: OrderStatus;
  createdAt: string;
  isPartial: boolean;
  line: { id: string; name: string };
  createdBy: { name: string; email: string };
  _count: { items: number };
};

export type OrderDetail = {
  id: string;
  status: OrderStatus;
  createdAt: string;
  startedArmadoAt: string | null;
  isPartial: boolean;
  line: { id: string; name: string };
  createdBy: { name: string; email: string };
  items: Array<{
    id: string;
    requestedQuantity: string;
    deliveredQuantity: string | null;
    depotReviewQuantity: string | null;
    finalLineControlQuantity: string | null;
    qualityStatus: string | null;
    observations: string | null;
    supply: {
      sku: string;
      name: string;
      unit: string;
      isVariable: boolean;
    };
    pickLocationShelf: { fullCode: string } | null;
    allocations: OrderItemAllocationDto[];
    availableLocations: OrderPickLocationDto[];
    rolls: Array<{
      id: string;
      rollIndex: number;
      requestedVal: string;
      armadoVal: string | null;
      depotReviewVal: string | null;
      lineControlVal: string | null;
    }>;
  }>;
};

export type { OrderFloorMapDto };

export type ImportResult = {
  processed: number;
  created: number;
  updated: number;
  errors: string[];
};

export type TrilayExportPayload = {
  orderId: string;
  line: string;
  status: string;
  exportedAt: string;
  items: Array<{
    sku: string;
    name: string;
    trilayUnit: string | null;
    lineControlQuantity: number;
    conversionFactor: number;
    trilayQuantity: number;
  }>;
};

export type SupplyDto = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  supplierCode: string | null;
  isVariable: boolean;
  defaultLot: string | null;
  active: boolean;
  rubro?: string | null;
  proveedor?: string | null;
  codTrilay2?: string | null;
  codVtxFull?: string | null;
  responsable?: string | null;
  costo?: string | number | null;
  mon?: string | null;
  cantXBulto?: string | number | null;
  um2?: string | null;
  masterBox?: string | null;
  nombreVtx?: string | null;
  pto3?: string | null;
  condicion?: string | null;
  clase?: string | null;
  linea?: string | null;
  tipo?: string | null;
  estado?: string | null;
  ncm?: string | null;
  defaultLocationShelf: { id: string; fullCode: string; code: string } | null;
  suppliers?: Array<{
    id: string;
    proveedor: string;
    codProv: string | null;
    costo: string | number | null;
    mon: string | null;
    responsable: string | null;
  }>;
  inventories: Array<{
    id: string;
    lotNumber: string;
    proveedor?: string;
    quantity: string;
    locationShelf: { id: string; fullCode: string; code: string };
  }>;
};

/** Minimal CSV parser (comma-separated, header row required). */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) =>
    h.trim().toLowerCase().replace(/\s+/g, ' '),
  );

  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = (cols[i] ?? '').trim();
    });
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  result.push(current);
  return result;
}
