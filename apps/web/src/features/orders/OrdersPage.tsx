import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { OrderStatus } from '@wms/shared';
import {
  createOrder,
  fetchLines,
  fetchOrder,
  fetchOrderMaps,
  fetchOrders,
  fetchPickingRoute,
  fetchSupplies,
  saveArmado,
  saveDepotReview,
  saveLineControl,
  transitionOrder,
  type LineDto,
  type OrderDetail,
  type OrderFloorMapDto,
  type OrderListFilters,
  type OrderListItem,
  type PickingRouteDto,
  type SupplyDto,
} from '../../shared/api';
import { useRole } from '../../shared/role-context';
import { WarehouseMapView } from '../map/WarehouseMapView';
import { OperatorPickView } from './OperatorPickView';

type AllocDraft = { locationShelfId: string; quantity: string };

const NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  [OrderStatus.CREADO]: OrderStatus.EN_ARMADO,
  [OrderStatus.EN_ARMADO]: OrderStatus.REVISION_DEPOSITO,
  [OrderStatus.REVISION_DEPOSITO]: OrderStatus.CONTROL_LINEA,
};

const STATUS_OPTIONS: Array<{ value: '' | OrderStatus; label: string }> = [
  { value: '', label: 'Todos' },
  { value: OrderStatus.CREADO, label: 'Creado' },
  { value: OrderStatus.EN_ARMADO, label: 'En armado' },
  { value: OrderStatus.REVISION_DEPOSITO, label: 'Rev. depósito' },
  { value: OrderStatus.CONTROL_LINEA, label: 'Control línea' },
  { value: OrderStatus.EXPORTADO_TRILAY, label: 'Exportado' },
  { value: OrderStatus.CANCELADO, label: 'Cancelado' },
];

const STATUS_LABEL: Record<OrderStatus, string> = {
  [OrderStatus.CREADO]: 'Creado',
  [OrderStatus.EN_ARMADO]: 'En armado',
  [OrderStatus.REVISION_DEPOSITO]: 'Rev. depósito',
  [OrderStatus.CONTROL_LINEA]: 'Control línea',
  [OrderStatus.EXPORTADO_TRILAY]: 'Exportado',
  [OrderStatus.CANCELADO]: 'Cancelado',
};

function statusClass(status: OrderStatus) {
  return `badge status-${status.toLowerCase()}`;
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayFilter(day: string): Pick<OrderListFilters, 'from' | 'to'> {
  return { from: day, to: day };
}

export function OrdersPage() {
  const { role } = useRole();
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [lines, setLines] = useState<LineDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [lineId, setLineId] = useState('');
  const [multiplier, setMultiplier] = useState(1);
  const [createMode, setCreateMode] = useState<'line' | 'custom'>('line');
  const [supplies, setSupplies] = useState<SupplyDto[]>([]);
  const [customItems, setCustomItems] = useState<
    Array<{ supplyId: string; quantity: number }>
  >([]);
  const [pickSupplyId, setPickSupplyId] = useState('');
  const [pickSupplyText, setPickSupplyText] = useState('');
  const [pickQty, setPickQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [filters, setFilters] = useState<OrderListFilters>(() => ({
    q: '',
    status: '',
    lineId: '',
    ...dayFilter(todayIso()),
  }));
  const [appliedFilters, setAppliedFilters] = useState(filters);
  const detailReqRef = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setAppliedFilters(filters), 300);
    return () => window.clearTimeout(t);
  }, [filters]);

  const loadList = useCallback(async () => {
    const o = await fetchOrders(role, appliedFilters);
    setOrders(o);
  }, [role, appliedFilters]);

  useEffect(() => {
    void Promise.all([fetchLines(role), fetchSupplies(role)])
      .then(([l, s]) => {
        setLines(l);
        setSupplies(s);
        if (l[0]) setLineId((prev) => prev || l[0].id);
        if (s[0]) setPickSupplyId((prev) => prev || s[0].id);
      })
      .catch(() => undefined);
  }, [role]);

  const loadDetail = useCallback(
    async (id: string) => {
      const req = ++detailReqRef.current;
      setSelectedId(id);
      try {
        const d = await fetchOrder(role, id);
        if (req !== detailReqRef.current) return d;
        setDetail(d);
        return d;
      } catch (err) {
        if (req === detailReqRef.current) {
          setDetail(null);
        }
        throw err;
      }
    },
    [role],
  );

  useEffect(() => {
    void loadList().catch((err) =>
      setError(err instanceof Error ? err.message : 'Error al cargar'),
    );
  }, [loadList]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!lineId) return;
    setBusy(true);
    setError(null);
    try {
      if (createMode === 'custom' && customItems.length === 0) {
        setError('Agregá al menos un producto al pedido');
        setBusy(false);
        return;
      }
      const created = await createOrder(
        role,
        createMode === 'custom'
          ? { lineId, items: customItems }
          : { lineId, multiplier },
      );
      setShowCreate(false);
      setCustomItems([]);
      await loadList();
      await loadDetail(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear');
    } finally {
      setBusy(false);
    }
  }

  /**
   * Advance exactly one step from `fromStatus` (defaults to current detail).
   * Important: saveArmado may already move CREADO → EN_ARMADO; we must not
   * then treat EN_ARMADO as the base and skip ahead to REVISION_DEPOSITO.
   */
  const advance = useCallback(
    async (fromStatus?: OrderStatus, savedDetail?: OrderDetail) => {
      if (!detail) return;
      const base = fromStatus ?? detail.status;
      const nextStatus = NEXT[base];
      if (!nextStatus) return;

      setError(null);
      if (savedDetail && savedDetail.status === nextStatus) {
        // Side-effect of save already reached the intended next status.
        setDetail(savedDetail);
        await loadList();
        return;
      }
      if (savedDetail && savedDetail.status !== base) {
        setDetail(savedDetail);
        await loadList();
        setError(
          `El pedido ya está en ${STATUS_LABEL[savedDetail.status]}; no se avanzó.`,
        );
        return;
      }
      await transitionOrder(role, detail.id, nextStatus);
      await Promise.all([loadDetail(detail.id), loadList()]);
    },
    [detail, role, loadDetail, loadList],
  );

  const cancelOrder = useCallback(async () => {
    if (!detail) return;
    if (!window.confirm('¿Seguro que querés cancelar este pedido?')) return;
    setBusy(true);
    setError(null);
    try {
      await transitionOrder(role, detail.id, OrderStatus.CANCELADO);
      await Promise.all([loadDetail(detail.id), loadList()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cancelar');
    } finally {
      setBusy(false);
    }
  }, [detail, role, loadDetail, loadList]);

  const selectedLine = lines.find((l) => l.id === lineId) ?? null;
  const previewItems = useMemo(() => {
    if (!selectedLine) return [];
    const m = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
    return selectedLine.bomItems.map((b) => ({
      sku: b.supply.sku,
      name: b.supply.name,
      isVariable: b.supply.isVariable,
      base: Number(b.baseQuantity),
      qty: Number(b.baseQuantity) * m,
    }));
  }, [selectedLine, multiplier]);

  return (
    <section>
      <div className="page-head">
        <header className="page-header">
          <h1>Pedidos</h1>
          <p>Cola de trabajo: armado, revisión y control de línea.</p>
        </header>
        <button
          type="button"
          onClick={() => {
            setShowCreate((v) => !v);
            setError(null);
          }}
        >
          {showCreate ? 'Cancelar' : 'Nuevo pedido'}
        </button>
      </div>

      {error && <p className="status-line error">{error}</p>}

      {showCreate && (
        <form className="panel-form create-drawer order-create" onSubmit={onCreate}>
          <h2 className="section-title">Nuevo pedido</h2>
          <div className="form-grid">
            <label>
              Modo
              <select
                value={createMode}
                onChange={(e) =>
                  setCreateMode(e.target.value as 'line' | 'custom')
                }
              >
                <option value="line">Desde línea (BOM)</option>
                <option value="custom">Personalizado (elegir productos)</option>
              </select>
            </label>
            <label>
              Línea de producción
              <select
                value={lineId}
                onChange={(e) => setLineId(e.target.value)}
                required
              >
                {lines.length === 0 && <option value="">Sin líneas</option>}
                {lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            {createMode === 'line' && (
              <label>
                Multiplicador
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={multiplier}
                  onChange={(e) => setMultiplier(Number(e.target.value))}
                />
              </label>
            )}
          </div>

          {createMode === 'custom' && (
            <div className="order-preview">
              <div className="form-grid">
                <label>
                  Producto
                  <input
                    list="order-supply-options"
                    placeholder="Buscar por SKU o nombre…"
                    value={pickSupplyText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPickSupplyText(val);
                      const lower = val.trim().toLowerCase();
                      const match = supplies.find(
                        (s) =>
                          `${s.sku} — ${s.name}`.toLowerCase() === lower ||
                          s.sku.toLowerCase() === lower,
                      );
                      setPickSupplyId(match?.id ?? '');
                    }}
                  />
                  <datalist id="order-supply-options">
                    {supplies.map((s) => (
                      <option key={s.id} value={`${s.sku} — ${s.name}`} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Cantidad
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={pickQty}
                    onChange={(e) => setPickQty(Number(e.target.value))}
                  />
                </label>
                <div style={{ alignSelf: 'end' }}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!pickSupplyId || !(pickQty > 0)) return;
                      setCustomItems((prev) => {
                        const existing = prev.find(
                          (i) => i.supplyId === pickSupplyId,
                        );
                        if (existing) {
                          return prev.map((i) =>
                            i.supplyId === pickSupplyId
                              ? { ...i, quantity: i.quantity + pickQty }
                              : i,
                          );
                        }
                        return [
                          ...prev,
                          { supplyId: pickSupplyId, quantity: pickQty },
                        ];
                      });
                    }}
                  >
                    Agregar
                  </button>
                </div>
              </div>
              {customItems.length > 0 && (
                <table className="loc-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Nombre</th>
                      <th>Cantidad</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {customItems.map((item) => {
                      const s = supplies.find((x) => x.id === item.supplyId);
                      return (
                        <tr key={item.supplyId}>
                          <td>
                            <code className="loc-code">{s?.sku ?? ''}</code>
                          </td>
                          <td>{s?.name ?? item.supplyId}</td>
                          <td>
                            <strong>{item.quantity}</strong>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="ghost"
                              onClick={() =>
                                setCustomItems((prev) =>
                                  prev.filter(
                                    (i) => i.supplyId !== item.supplyId,
                                  ),
                                )
                              }
                            >
                              Quitar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {createMode === 'line' && selectedLine && previewItems.length === 0 && (
            <p className="status-line error">Esta línea no tiene BOM</p>
          )}

          {createMode === 'line' && previewItems.length > 0 && (
            <div className="order-preview">
              <table className="loc-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Nombre</th>
                    <th>Base</th>
                    <th>Cantidad</th>
                  </tr>
                </thead>
                <tbody>
                  {previewItems.map((item) => (
                    <tr key={item.sku}>
                      <td>
                        <code className="loc-code">{item.sku}</code>
                      </td>
                      <td>{item.name}</td>
                      <td>{item.base}</td>
                      <td>
                        <strong>{item.qty}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="loc-step-actions">
            <button
              type="submit"
              disabled={busy || !lineId || previewItems.length === 0}
            >
              Crear pedido
            </button>
          </div>
        </form>
      )}

      <div className="filters-bar">
        <label>
          Buscar
          <input
            value={filters.q ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, q: e.target.value }))
            }
            placeholder="Línea, SKU…"
          />
        </label>
        <label>
          Estado
          <select
            value={filters.status ?? ''}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                status: e.target.value as OrderStatus | '',
              }))
            }
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.label} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Línea
          <select
            value={filters.lineId ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, lineId: e.target.value }))
            }
          >
            <option value="">Todas</option>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Día
          <input
            type="date"
            value={filters.from ?? ''}
            onChange={(e) =>
              setFilters((f) => ({ ...f, ...dayFilter(e.target.value) }))
            }
          />
        </label>
        <div className="order-filter-actions">
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setFilters({
                q: '',
                status: '',
                lineId: '',
                ...dayFilter(todayIso()),
              })
            }
          >
            Hoy
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setFilters({
                q: '',
                status: '',
                lineId: '',
                from: '',
                to: '',
              })
            }
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="workspace">
        <div className="panel workspace-list">
          <div className="workspace-list-head">
            <h2>Cola</h2>
            <span className="workspace-count">{orders.length}</span>
          </div>

          <div className="workspace-scroll">
            {orders.length === 0 ? (
              <div className="empty-state">
                <strong>Sin pedidos</strong>
                Cambiá filtros o creá uno nuevo.
              </div>
            ) : (
              <ul className="order-list">
                {orders.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      className={
                        selectedId === o.id
                          ? 'entity-row active'
                          : 'entity-row'
                      }
                      onClick={() => void loadDetail(o.id)}
                    >
                      <span className="sku">{o.line.name}</span>
                      <div className="row-meta">
                        <span className={statusClass(o.status)}>
                          {STATUS_LABEL[o.status]}
                        </span>
                      </div>
                      <span className="name">
                        {o._count.items} ítems ·{' '}
                        {new Date(o.createdAt).toLocaleString()} · …
                        {o.id.slice(-6)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="panel workspace-detail">
          {!detail && (
            <div className="empty-state">
              <strong>Seleccioná un pedido</strong>
              Acá se arma, revisa y controla la ruta de picking.
            </div>
          )}
          {detail && (
            <OrderDetailPanel
              detail={detail}
              busy={busy}
              onAdvance={advance}
              onCancel={cancelOrder}
              setBusy={setBusy}
              setError={setError}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function OrderDetailPanel({
  detail,
  busy,
  onAdvance,
  onCancel,
  setBusy,
  setError,
}: {
  detail: OrderDetail;
  busy: boolean;
  onAdvance: (fromStatus?: OrderStatus, savedDetail?: OrderDetail) => Promise<void>;
  onCancel: () => Promise<void>;
  setBusy: (v: boolean) => void;
  setError: (v: string | null) => void;
}) {
  const { role } = useRole();
  const next = NEXT[detail.status];

  const [qty, setQty] = useState<Record<string, string>>({});
  const [allocs, setAllocs] = useState<Record<string, AllocDraft[]>>({});
  const [floors, setFloors] = useState<OrderFloorMapDto[]>([]);
  const [floorIdx, setFloorIdx] = useState(0);
  const [route, setRoute] = useState<PickingRouteDto | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [operatorMode, setOperatorMode] = useState(false);
  const [showRouteLine, setShowRouteLine] = useState(true);
  const [animateRoute, setAnimateRoute] = useState(true);

  const canEditArmado =
    detail.status === OrderStatus.CREADO ||
    detail.status === OrderStatus.EN_ARMADO;
  const canEditDepot = detail.status === OrderStatus.REVISION_DEPOSITO;
  const canEditLine = detail.status === OrderStatus.CONTROL_LINEA;
  const showMap =
    detail.status === OrderStatus.EN_ARMADO ||
    detail.status === OrderStatus.CREADO;

  useEffect(() => {
    setOperatorMode(false);
    setRoute(null);
    setRouteError(null);
    setRouteLoading(true);
    setFloors([]);
  }, [detail.id]);

  useEffect(() => {
    const init: Record<string, string> = {};
    const allocInit: Record<string, AllocDraft[]> = {};
    for (const item of detail.items) {
      if (item.supply.isVariable) {
        for (const roll of item.rolls) {
          const key = `${item.id}:roll:${roll.rollIndex}`;
          const val =
            detail.status === OrderStatus.REVISION_DEPOSITO
              ? roll.depotReviewVal ?? roll.armadoVal ?? roll.requestedVal
              : detail.status === OrderStatus.CONTROL_LINEA
                ? roll.lineControlVal ??
                  roll.depotReviewVal ??
                  roll.armadoVal ??
                  roll.requestedVal
                : roll.armadoVal ?? roll.requestedVal;
          init[key] = String(val);
        }
      } else {
        const val =
          detail.status === OrderStatus.REVISION_DEPOSITO
            ? item.depotReviewQuantity ??
              item.deliveredQuantity ??
              item.requestedQuantity
            : detail.status === OrderStatus.CONTROL_LINEA
              ? item.finalLineControlQuantity ??
                item.depotReviewQuantity ??
                item.deliveredQuantity ??
                item.requestedQuantity
              : item.deliveredQuantity ?? item.requestedQuantity;
        init[item.id] = String(val);
      }

      if (item.allocations?.length) {
        allocInit[item.id] = item.allocations.map((a) => ({
          locationShelfId: a.locationShelfId,
          quantity: String(a.quantity),
        }));
      } else if (item.availableLocations[0]) {
        allocInit[item.id] = [
          {
            locationShelfId: item.availableLocations[0].locationShelfId,
            quantity: String(
              item.deliveredQuantity ?? item.requestedQuantity,
            ),
          },
        ];
      } else {
        allocInit[item.id] = [];
      }
    }
    setQty(init);
    setAllocs(allocInit);
  }, [detail]);

  useEffect(() => {
    let cancelled = false;
    const orderId = detail.id;
    void fetchOrderMaps(role, orderId)
      .then((res) => {
        if (cancelled) return;
        setFloors(res.floors);
        setFloorIdx(0);
      })
      .catch(() => {
        if (!cancelled) setFloors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [role, detail.id, detail.status, detail.items]);

  useEffect(() => {
    let cancelled = false;
    const orderId = detail.id;
    setRouteLoading(true);
    setRouteError(null);
    void fetchPickingRoute(role, orderId)
      .then((r) => {
        if (cancelled) return;
        setRoute(r);
        setRouteLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setRoute(null);
        setRouteLoading(false);
        setRouteError(
          err instanceof Error ? err.message : 'No se pudo cargar el recorrido',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [role, detail.id, detail.status, detail.items]);

  async function persistStage(): Promise<OrderDetail | undefined> {
    if (canEditArmado) {
      const stockErr = validateArmadoStock(detail, allocs);
      if (stockErr) throw new Error(stockErr);
      return (await saveArmado(
        role,
        detail.id,
        buildArmadoPayload(detail, qty, allocs),
      )) as OrderDetail;
    }
    if (canEditDepot) {
      return (await saveDepotReview(
        role,
        detail.id,
        buildDepotPayload(detail, qty),
      )) as OrderDetail;
    }
    if (canEditLine) {
      return (await saveLineControl(
        role,
        detail.id,
        buildLinePayload(detail, qty),
      )) as OrderDetail;
    }
    return undefined;
  }

  async function saveAndAdvance() {
    const fromStatus = detail.status;
    setBusy(true);
    setError(null);
    try {
      const saved = stageLabel ? await persistStage() : undefined;
      // onAdvance manages its own busy flag; keep parent busy until refresh done
      await onAdvance(fromStatus, saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al avanzar');
    } finally {
      setBusy(false);
    }
  }

  const stageLabel = useMemo(() => {
    if (canEditArmado) return 'Guardar borrador';
    if (canEditDepot) return 'Guardar borrador';
    if (canEditLine) return 'Guardar borrador';
    return null;
  }, [canEditArmado, canEditDepot, canEditLine]);

  const activeFloor = floors[floorIdx] ?? null;
  const activeZoneId = activeFloor?.map.zoneLevelId ?? null;

  const floorStops = useMemo(() => {
    if (!activeZoneId) return [];
    if (canEditArmado) {
      const live: Array<{
        sequence: number;
        storageUnitId: string;
        orderItemId: string;
        sku: string;
        name: string;
        unit: string;
        fullCode: string;
        quantity: number;
        storageUnitCode: string;
        zoneLevelId: string;
        zoneCode: string;
      }> = [];
      const rackById = new Map(
        (activeFloor?.map.racks ?? []).map((r) => [r.id, r]),
      );
      const ex = activeFloor?.map.entranceX;
      const ey = activeFloor?.map.entranceY;
      for (const item of detail.items) {
        const byShelf = new Map(
          item.availableLocations.map((l) => [l.locationShelfId, l]),
        );
        for (const row of allocs[item.id] ?? []) {
          const q = Number(row.quantity);
          if (!(q > 0)) continue;
          const loc = byShelf.get(row.locationShelfId);
          if (!loc || loc.zoneLevelId !== activeZoneId) continue;
          live.push({
            sequence: 0,
            storageUnitId: loc.storageUnitId,
            orderItemId: item.id,
            sku: item.supply.sku,
            name: item.supply.name,
            unit: item.supply.unit,
            fullCode: loc.fullCode,
            quantity: q,
            storageUnitCode: loc.storageUnitCode,
            zoneLevelId: loc.zoneLevelId,
            zoneCode: '',
          });
        }
      }
      if (ex != null && ey != null) {
        live.sort((a, b) => {
          const ra = rackById.get(a.storageUnitId);
          const rb = rackById.get(b.storageUnitId);
          const da =
            ra?.mapX != null && ra?.mapY != null
              ? Math.hypot(ra.mapX - ex, ra.mapY - ey)
              : Infinity;
          const db =
            rb?.mapX != null && rb?.mapY != null
              ? Math.hypot(rb.mapX - ex, rb.mapY - ey)
              : Infinity;
          return da - db;
        });
      }
      live.forEach((s, i) => {
        s.sequence = i + 1;
      });
      if (live.length > 0) return live;
    }
    if (!route?.complete) return [];
    return route.stops.filter((s) => s.zoneLevelId === activeZoneId);
  }, [route, activeZoneId, activeFloor, canEditArmado, detail.items, allocs]);

  const unitLabels = useMemo(() => {
    if (floorStops.length > 0) {
      const labels: Record<string, string> = {};
      for (const stop of floorStops) {
        const prev = labels[stop.storageUnitId];
        labels[stop.storageUnitId] = prev
          ? `${prev}, ${stop.sequence}`
          : String(stop.sequence);
      }
      return labels;
    }
    if (!activeFloor) return {};
    const labels: Record<string, string> = {};
    for (const [unitId, skus] of Object.entries(activeFloor.unitSkus)) {
      labels[unitId] = skus.join(', ');
    }
    return labels;
  }, [floorStops, activeFloor]);

  const routePickUnitIds = useMemo(
    () => [...new Set(floorStops.map((s) => s.storageUnitId))],
    [floorStops],
  );

  const canOperate =
    !!route?.complete && route.stops.length > 0;

  if (operatorMode && route?.complete) {
    return (
      <OperatorPickView
        route={route}
        floors={floors}
        lineName={detail.line.name}
        onExit={() => setOperatorMode(false)}
      />
    );
  }

  return (
    <div>
      <div className="workspace-detail-head">
        <div>
          <h2>{detail.line.name}</h2>
          <p className="workspace-detail-meta">
            <span className={statusClass(detail.status)}>
              {STATUS_LABEL[detail.status]}
            </span>
            {' · '}
            {detail.createdBy.name}
            {' · …'}
            {detail.id.slice(-6)}
          </p>
        </div>
        <div className="actions">
          {canOperate && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setOperatorMode(true)}
            >
              Modo operador
            </button>
          )}
          {(detail.status === OrderStatus.CREADO ||
            detail.status === OrderStatus.EN_ARMADO ||
            detail.status === OrderStatus.REVISION_DEPOSITO) && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void onCancel()}
            >
              Cancelar pedido
            </button>
          )}
          {next && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveAndAdvance()}
            >
              Avanzar → {STATUS_LABEL[next]}
            </button>
          )}
        </div>
      </div>

      {showMap && floors.length > 0 && (
        <div className="order-pick-map">
          <div className="toolbar">
            <label>
              Piso
              <select
                value={floorIdx}
                onChange={(e) => setFloorIdx(Number(e.target.value))}
              >
                {floors.map((f, i) => (
                  <option key={f.map.zoneLevelId} value={i}>
                    {f.map.warehouseCode} — {f.map.zoneName}
                  </option>
                ))}
              </select>
            </label>
            {route?.complete && floorStops.length > 0 && (
              <>
                <label className="wh-route-toggle">
                  <input
                    type="checkbox"
                    checked={showRouteLine}
                    onChange={(e) => setShowRouteLine(e.target.checked)}
                  />
                  Ruta en pasillos (ida/vuelta separadas)
                </label>
                {showRouteLine && (
                  <label className="wh-route-toggle">
                    <input
                      type="checkbox"
                      checked={animateRoute}
                      onChange={(e) => setAnimateRoute(e.target.checked)}
                    />
                    Animar flujo
                  </label>
                )}
              </>
            )}
          </div>
          <div className="map-legend">
            <span className="leg-stock">Stock del pedido</span>
            <span className="leg-pick">Parada del recorrido</span>
            {showRouteLine && floorStops.length > 0 && (
              <span className="leg-route">Ruta por pasillos</span>
            )}
            {activeFloor?.map.entranceX != null && (
              <span className="leg-entrance">Entrada</span>
            )}
          </div>
          {activeFloor && (
            <WarehouseMapView
              map={activeFloor.map}
              stockUnitIds={activeFloor.stockUnitIds}
              highlightUnitIds={
                floorStops.length > 0
                  ? [...new Set(floorStops.map((s) => s.storageUnitId))]
                  : route?.complete
                    ? routePickUnitIds
                    : activeFloor.pickUnitIds
              }
              unitLabels={unitLabels}
              routeStops={floorStops}
              showRoute={showRouteLine}
              animatedRoute={animateRoute}
            />
          )}
        </div>
      )}

      <div className="section-block picking-route-panel">
        <h3 className="section-title">Recorrido de picking</h3>
        {routeLoading && !route && (
          <p className="status-line">Cargando recorrido…</p>
        )}
        {routeError && (
          <p className="status-line error">{routeError}</p>
        )}
        {route && !route.complete && (
          <p className="status-line">
            Faltan ubicaciones en {route.missingItemIds.length} ítem(s).
            Confirmá de dónde se saca cada insumo para armar el recorrido.
          </p>
        )}
        {route?.complete && route.stops.length === 0 && (
          <p className="status-line">Sin paradas</p>
        )}
        {route?.complete && route.stops.length > 0 && (
          <>
            <p className="status-line">
              Recorrido listo ({route.stops.length} paradas).{' '}
              <button
                type="button"
                className="linkish"
                onClick={() => setOperatorMode(true)}
              >
                Abrir modo operador
              </button>
            </p>
            <ol className="pick-route pick-route-stops">
              {route.stops.map((stop) => {
                const onThisFloor =
                  !activeZoneId || stop.zoneLevelId === activeZoneId;
                return (
                  <li
                    key={`${stop.orderItemId}-${stop.fullCode}-${stop.sequence}`}
                    className={
                      onThisFloor ? undefined : 'route-stop-other-floor'
                    }
                  >
                    <div className="pick-meta">
                      <span className="seq">{stop.sequence}</span>
                      <div>
                        <div className="sku">{stop.sku}</div>
                        <div className="name">{stop.name}</div>
                        <code className="full-code">{stop.fullCode}</code>
                        <div className="name">
                          {stop.zoneCode} · {stop.storageUnitCode}
                        </div>
                      </div>
                      <div className="qty">
                        {stop.quantity} {stop.unit}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>

      <h3 className="section-title" style={{ marginTop: '1.15rem' }}>
        Ítems del pedido
      </h3>
      <ol className="pick-route">
        {detail.items.map((item) => (
          <li key={item.id}>
            <div className="pick-meta pick-meta-item">
              <div>
                <div className="sku">{item.supply.sku}</div>
                <div className="name">{item.supply.name}</div>
                <code className="full-code">
                  {item.allocations?.length
                    ? item.allocations.map((a) => a.fullCode).join(' · ')
                    : (item.pickLocationShelf?.fullCode ?? 'Sin ubicación')}
                </code>
              </div>
              <div className="qty">
                ped: {Number(item.requestedQuantity)} {item.supply.unit}
              </div>
            </div>

            {canEditArmado && (
              <AllocationEditor
                item={item}
                rows={allocs[item.id] ?? []}
                disabled={busy}
                onChange={(rows) =>
                  setAllocs((prev) => ({ ...prev, [item.id]: rows }))
                }
              />
            )}

            {item.supply.isVariable ? (
              <div className="rolls">
                {item.rolls.map((roll) => {
                  const key = `${item.id}:roll:${roll.rollIndex}`;
                  return (
                    <label key={roll.id}>
                      Rollo {roll.rollIndex}
                      <input
                        type="number"
                        step="any"
                        value={qty[key] ?? ''}
                        disabled={!stageLabel}
                        onChange={(e) =>
                          setQty((q) => ({ ...q, [key]: e.target.value }))
                        }
                      />
                    </label>
                  );
                })}
              </div>
            ) : (
              !canEditArmado && (
                <label className="inline-qty">
                  Cantidad etapa
                  <input
                    type="number"
                    step="any"
                    value={qty[item.id] ?? ''}
                    disabled={!stageLabel}
                    onChange={(e) =>
                      setQty((q) => ({ ...q, [item.id]: e.target.value }))
                    }
                  />
                </label>
              )
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function availableByShelf(
  locs: OrderDetail['items'][number]['availableLocations'],
) {
  const map = new Map<string, { fullCode: string; quantity: number; storageUnitCode: string }>();
  for (const loc of locs) {
    const prev = map.get(loc.locationShelfId);
    if (prev) {
      prev.quantity += loc.quantity;
    } else {
      map.set(loc.locationShelfId, {
        fullCode: loc.fullCode,
        quantity: loc.quantity,
        storageUnitCode: loc.storageUnitCode,
      });
    }
  }
  return map;
}

function validateArmadoStock(
  detail: OrderDetail,
  allocs: Record<string, AllocDraft[]>,
): string | null {
  for (const item of detail.items) {
    const byShelf = availableByShelf(item.availableLocations);
    const needed = new Map<string, number>();
    for (const row of allocs[item.id] ?? []) {
      const qty = Number(row.quantity);
      if (!(qty > 0) || !row.locationShelfId) continue;
      needed.set(
        row.locationShelfId,
        (needed.get(row.locationShelfId) ?? 0) + qty,
      );
    }
    for (const [shelfId, qty] of needed) {
      const avail = byShelf.get(shelfId)?.quantity ?? 0;
      const code = byShelf.get(shelfId)?.fullCode ?? shelfId;
      if (qty > avail) {
        return `Stock insuficiente de ${item.supply.sku} en ${code}: pedís ${qty}, hay ${avail}`;
      }
    }
  }
  return null;
}

function AllocationEditor({
  item,
  rows,
  disabled,
  onChange,
}: {
  item: OrderDetail['items'][number];
  rows: AllocDraft[];
  disabled: boolean;
  onChange: (rows: AllocDraft[]) => void;
}) {
  const options = item.availableLocations;
  const stockMap = availableByShelf(options);
  if (!options.length) {
    return <p className="status-line error">Sin stock en ninguna ubicación</p>;
  }

  // Dedupe options by shelf for the select (summed qty already in stockMap)
  const shelfOptions = [...stockMap.entries()].map(([id, v]) => ({
    locationShelfId: id,
    fullCode: v.fullCode,
    quantity: v.quantity,
    storageUnitCode: v.storageUnitCode,
  }));

  function updateRow(index: number, patch: Partial<AllocDraft>) {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  return (
    <div className="alloc-list">
      {rows.map((row, index) => {
        const loc = stockMap.get(row.locationShelfId);
        const qty = Number(row.quantity);
        const over =
          Number.isFinite(qty) && qty > 0 && loc != null && qty > loc.quantity;
        return (
          <div key={`${row.locationShelfId}-${index}`} className="alloc-row">
            <label>
              Ubicación
              <select
                value={row.locationShelfId}
                disabled={disabled}
                onChange={(e) =>
                  updateRow(index, { locationShelfId: e.target.value })
                }
              >
                {shelfOptions.map((o) => (
                  <option key={o.locationShelfId} value={o.locationShelfId}>
                    {o.fullCode} ({o.quantity} disp.)
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cant.
              <input
                type="number"
                min={0}
                step="any"
                value={row.quantity}
                disabled={disabled}
                onChange={(e) => updateRow(index, { quantity: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={disabled || rows.length <= 1}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              Quitar
            </button>
            {loc && (
              <span className={over ? 'stock-hint error' : 'stock-hint'}>
                {loc.storageUnitCode} · stock {loc.quantity}
                {over ? ` · falta ${qty - loc.quantity}` : ''}
              </span>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="secondary"
        disabled={disabled || shelfOptions.length <= rows.length}
        onClick={() => {
          const used = new Set(rows.map((r) => r.locationShelfId));
          const next = shelfOptions.find((o) => !used.has(o.locationShelfId));
          if (!next) return;
          const currentSum = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
          const target = Number(item.deliveredQuantity ?? item.requestedQuantity);
          const remaining = Math.max(0, target - currentSum);
          const suggested = remaining > 0 ? Math.min(next.quantity, remaining) : 0;
          onChange([
            ...rows,
            { locationShelfId: next.locationShelfId, quantity: String(suggested) },
          ]);
        }}
      >
        + Otra ubicación
      </button>
    </div>
  );
}

function buildArmadoPayload(
  detail: OrderDetail,
  qty: Record<string, string>,
  allocs: Record<string, AllocDraft[]>,
) {
  return detail.items.map((item) => {
    const allocations = (allocs[item.id] ?? [])
      .map((a) => ({
        locationShelfId: a.locationShelfId,
        quantity: Number(a.quantity),
      }))
      .filter((a) => a.quantity > 0 && a.locationShelfId);

    if (item.supply.isVariable) {
      return {
        orderItemId: item.id,
        allocations: allocations.length ? allocations : undefined,
        rolls: item.rolls.map((r) => ({
          rollIndex: r.rollIndex,
          armadoVal: Number(qty[`${item.id}:roll:${r.rollIndex}`] ?? 0),
        })),
      };
    }
    return {
      orderItemId: item.id,
      allocations,
      deliveredQuantity: allocations.reduce((s, a) => s + a.quantity, 0),
    };
  });
}

function buildDepotPayload(
  detail: OrderDetail,
  qty: Record<string, string>,
) {
  return detail.items.map((item) => {
    if (item.supply.isVariable) {
      return {
        orderItemId: item.id,
        rolls: item.rolls.map((r) => ({
          rollIndex: r.rollIndex,
          depotReviewVal: Number(qty[`${item.id}:roll:${r.rollIndex}`] ?? 0),
        })),
      };
    }
    return {
      orderItemId: item.id,
      depotReviewQuantity: Number(qty[item.id] ?? 0),
    };
  });
}

function buildLinePayload(
  detail: OrderDetail,
  qty: Record<string, string>,
) {
  return detail.items.map((item) => {
    if (item.supply.isVariable) {
      return {
        orderItemId: item.id,
        qualityStatus: 'OK',
        rolls: item.rolls.map((r) => ({
          rollIndex: r.rollIndex,
          lineControlVal: Number(qty[`${item.id}:roll:${r.rollIndex}`] ?? 0),
        })),
      };
    }
    return {
      orderItemId: item.id,
      finalLineControlQuantity: Number(qty[item.id] ?? 0),
      qualityStatus: 'OK',
    };
  });
}
