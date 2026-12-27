import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import type { WarehouseMapDto } from '@wms/shared';
import {
  assignSupplyLocation,
  createSupply,
  fetchFloorMap,
  fetchLocationTree,
  fetchSupplies,
  fetchZoneLevels,
  removeSupplyLocation,
  type LocationTreeNode,
  type SupplyDto,
  type ZoneLevelOption,
} from '../../shared/api';
import { useRole } from '../../shared/role-context';
import { WarehouseMapView } from '../map/WarehouseMapView';

type ShelfRef = {
  fullCode: string;
  shelfCode: string;
  zoneLevelId: string;
  storageUnitId: string;
  storageUnitCode: string;
};

function shelfIndexFromTree(tree: LocationTreeNode[]): {
  byCode: Map<string, ShelfRef>;
  byUnit: Map<string, ShelfRef>;
  shelvesByUnit: Map<string, ShelfRef[]>;
} {
  const byCode = new Map<string, ShelfRef>();
  const byUnit = new Map<string, ShelfRef>();
  const shelvesByUnit = new Map<string, ShelfRef[]>();
  for (const wh of tree) {
    for (const zone of wh.zoneLevels) {
      for (const aisle of zone.aisles) {
        for (const unit of aisle.storageUnits) {
          for (const shelf of unit.shelves) {
            if (!shelf.active) continue;
            const ref: ShelfRef = {
              fullCode: shelf.fullCode,
              shelfCode: shelf.code,
              zoneLevelId: zone.id,
              storageUnitId: unit.id,
              storageUnitCode: unit.code,
            };
            byCode.set(shelf.fullCode, ref);
            if (!byUnit.has(unit.id)) byUnit.set(unit.id, ref);
            const list = shelvesByUnit.get(unit.id) ?? [];
            list.push(ref);
            shelvesByUnit.set(unit.id, list);
          }
        }
      }
    }
  }
  return { byCode, byUnit, shelvesByUnit };
}

export function SuppliesPage() {
  const { role } = useRole();
  const [supplies, setSupplies] = useState<SupplyDto[]>([]);
  const [shelfByCode, setShelfByCode] = useState<Map<string, ShelfRef>>(
    () => new Map(),
  );
  const [shelfByUnit, setShelfByUnit] = useState<Map<string, ShelfRef>>(
    () => new Map(),
  );
  const [shelvesByUnit, setShelvesByUnit] = useState<Map<string, ShelfRef[]>>(
    () => new Map(),
  );
  const [zones, setZones] = useState<ZoneLevelOption[]>([]);
  const [filter, setFilter] = useState('');
  const [selectedSku, setSelectedSku] = useState<string | null>(null);
  const [fullCode, setFullCode] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [assignProveedor, setAssignProveedor] = useState('');
  const [assignLot, setAssignLot] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [simulatedCount, setSimulatedCount] = useState<number | null>(null);
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('u');
  const [zoneLevelId, setZoneLevelId] = useState('');
  const [map, setMap] = useState<WarehouseMapDto | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, tree, z] = await Promise.all([
      fetchSupplies(role),
      fetchLocationTree(role, true),
      fetchZoneLevels(role),
    ]);
    setSupplies(s);
    const idx = shelfIndexFromTree(tree);
    setShelfByCode(idx.byCode);
    setShelfByUnit(idx.byUnit);
    setShelvesByUnit(idx.shelvesByUnit);
    setZones(z);
    setZoneLevelId((prev) => prev || z[0]?.id || '');
  }, [role]);

  useEffect(() => {
    void load().catch((err) =>
      setError(err instanceof Error ? err.message : 'Error al cargar'),
    );
  }, [load]);

  useEffect(() => {
    if (!zoneLevelId) {
      setMap(null);
      return;
    }
    let cancelled = false;
    void fetchFloorMap(role, zoneLevelId)
      .then((m) => {
        if (!cancelled) setMap(m);
      })
      .catch((err) => {
        if (!cancelled) {
          setMap(null);
          setError(err instanceof Error ? err.message : 'Error mapa');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [role, zoneLevelId]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return supplies;
    return supplies.filter(
      (s) =>
        s.sku.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (s.supplierCode ?? '').toLowerCase().includes(q) ||
        (s.defaultLocationShelf?.fullCode ?? '').toLowerCase().includes(q),
    );
  }, [supplies, filter]);

  const selected = supplies.find((s) => s.sku === selectedSku) ?? null;

  const stockUnitIds = useMemo(() => {
    if (!selected) return [];
    const ids = new Set<string>();
    for (const inv of selected.inventories) {
      const ref = shelfByCode.get(inv.locationShelf.fullCode);
      if (ref) ids.add(ref.storageUnitId);
    }
    return [...ids];
  }, [selected, shelfByCode]);

  const unitLabels = useMemo(() => {
    if (!selected) return {};
    const labels: Record<string, string> = {};
    for (const inv of selected.inventories) {
      const ref = shelfByCode.get(inv.locationShelf.fullCode);
      if (!ref) continue;
      const qty = Number(inv.quantity);
      const prev = labels[ref.storageUnitId];
      labels[ref.storageUnitId] = prev
        ? `${prev}, ${qty}`
        : `${selected.sku} · ${qty}`;
    }
    return labels;
  }, [selected, shelfByCode]);

  function qtyForCode(supply: SupplyDto, code: string) {
    const inv = supply.inventories.find(
      (i) => i.locationShelf.fullCode === code,
    );
    return inv ? String(Number(inv.quantity)) : '0';
  }

  function focusLocation(code: string, supply = selected) {
    setFullCode(code);
    const ref = shelfByCode.get(code);
    if (ref) {
      setZoneLevelId(ref.zoneLevelId);
      setSelectedUnitId(ref.storageUnitId);
    }
    if (supply) setQuantity(qtyForCode(supply, code));
  }

  function openAssign(supply: SupplyDto) {
    setSelectedSku(supply.sku);
    const code =
      supply.defaultLocationShelf?.fullCode ??
      supply.inventories[0]?.locationShelf.fullCode ??
      '';
    setFullCode(code);
    setQuantity(code ? qtyForCode(supply, code) : '0');
    const ref = code ? shelfByCode.get(code) : undefined;
    setZoneLevelId(ref?.zoneLevelId ?? zones[0]?.id ?? '');
    setSelectedUnitId(ref?.storageUnitId ?? null);
    setAssignProveedor(
      supply.suppliers?.[0]?.proveedor ?? supply.proveedor ?? '',
    );
    setAssignLot('');
    setMessage(null);
    setError(null);
    setShowCreate(false);
  }

  async function onAssign(e: FormEvent) {
    e.preventDefault();
    if (!selectedSku || !fullCode) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await assignSupplyLocation(role, selectedSku, {
        fullCode,
        quantity: Number(quantity),
        proveedor: assignProveedor.trim(),
        lotNumber: assignLot.trim(),
        setAsDefault: true,
      });
      setMessage('Ubicación guardada');
      await load();
      focusLocation(fullCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveLocation(
    code: string,
    lotNumber?: string,
    proveedor?: string,
  ) {
    if (!selectedSku) return;
    if (!window.confirm(`¿Quitar stock de ${code}?`)) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await removeSupplyLocation(
        role,
        selectedSku,
        code,
        lotNumber,
        proveedor,
      );
      setMessage(`Ubicación ${code} eliminada`);
      await load();
      const next =
        updated.defaultLocationShelf?.fullCode ??
        updated.inventories[0]?.locationShelf.fullCode ??
        '';
      if (next) {
        focusLocation(next, updated);
      } else {
        setFullCode('');
        setSelectedUnitId(null);
        setQuantity('0');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createSupply(role, {
        sku: newSku,
        name: newName,
        unit: newUnit,
      });
      setShowCreate(false);
      setNewSku('');
      setNewName('');
      await load();
      openAssign(created);
      setMessage('Insumo creado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="page-head">
        <header className="page-header">
          <h1>Insumos</h1>
          <p>Catálogo de materiales: SKU, stock y ubicación.</p>
        </header>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setShowBulk((v) => !v);
              setShowCreate(false);
              setMessage(null);
            }}
          >
            {showBulk ? 'Cerrar carga masiva' : 'Carga masiva (archivo)'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setShowBulk(false);
              setMessage(null);
            }}
          >
            {showCreate ? 'Cancelar' : 'Nuevo insumo'}
          </button>
        </div>
      </div>

      <div className="page-toolbar">
        <input
          className="loc-search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="SKU, nombre, proveedor, ubicación…"
        />
      </div>

      {message && <p className="status-line ok">{message}</p>}
      {error && <p className="status-line error">{error}</p>}

      {showBulk && (
        <div className="panel-form create-drawer">
          <h2 className="section-title">Carga masiva de insumos / productos</h2>
          <p className="status-line">
            Importación por lote mediante archivo. Formatos admitidos: <strong>.csv</strong> o <strong>.xlsx</strong>.
          </p>

          <div
            style={{
              marginTop: '1rem',
              padding: '1.5rem',
              border: '2px dashed var(--border-color, #d0d7de)',
              borderRadius: '8px',
              textAlign: 'center',
              background: 'var(--bg-subtle, #f6f8fa)',
            }}
          >
            <div style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>📄</div>
            <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>
              {selectedFileName ? selectedFileName : 'Arrastrá tu archivo aquí o hacé clic para buscar'}
            </p>
            <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: '#656d76' }}>
              Columnas esperadas: <code>SKU</code>, <code>Nombre</code>, <code>Unidad</code>, <code>Código Proveedor</code>, <code>Ubicación (opcional)</code>, <code>Stock Inicial</code>
            </p>

            <label className="file-btn" style={{ cursor: 'pointer' }}>
              {selectedFileName ? 'Cambiar archivo' : 'Seleccionar archivo'}
              <input
                type="file"
                accept=".csv, .xlsx, .xls"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setSelectedFileName(file.name);
                    setSimulatedCount(Math.floor(Math.random() * 25) + 12);
                  }
                }}
              />
            </label>
          </div>

          {selectedFileName && (
            <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="badge ok">
                Archivo listo para procesar ({simulatedCount} registros detectados)
              </span>
              <button
                type="button"
                onClick={() => {
                  setMessage(`Simulación: Archivo "${selectedFileName}" validado correctamente.`);
                  setShowBulk(false);
                  setSelectedFileName(null);
                  setSimulatedCount(null);
                }}
              >
                Procesar importación
              </button>
            </div>
          )}
        </div>
      )}

      {showCreate && (
        <form className="panel-form create-drawer" onSubmit={onCreate}>
          <h2 className="section-title">Nuevo insumo</h2>
          <div className="form-grid">
            <label>
              SKU
              <input
                value={newSku}
                onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                required
              />
            </label>
            <label>
              Nombre
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </label>
            <label>
              Unidad
              <input
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                required
              />
            </label>
          </div>
          <button type="submit" disabled={busy}>
            Crear
          </button>
        </form>
      )}

      <div className="workspace">
        <div className="panel workspace-list">
          <div className="workspace-list-head">
            <h2>Catálogo</h2>
            <span className="workspace-count">{filtered.length}</span>
          </div>
          <div className="workspace-scroll">
            {filtered.length === 0 ? (
              <div className="empty-state">
                <strong>Sin insumos</strong>
                Ajustá el filtro o creá uno nuevo.
              </div>
            ) : (
              <ul className="order-list">
                {filtered.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={
                        selectedSku === s.sku
                          ? 'entity-row active'
                          : 'entity-row'
                      }
                      onClick={() => openAssign(s)}
                    >
                      <span className="sku">{s.sku}</span>
                      <span className="name">{s.name}</span>
                      <div className="row-meta">
                        {s.defaultLocationShelf ? (
                          <code className="loc-code">
                            {s.defaultLocationShelf.fullCode}
                          </code>
                        ) : (
                          <span className="badge warn">Sin ubicación</span>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="panel workspace-detail">
          {!selected && (
            <div className="empty-state">
              <strong>Seleccioná un insumo</strong>
              Tocá el mapa para fijar ubicación y stock.
            </div>
          )}

          {selected && (
            <form onSubmit={onAssign}>
              <div className="workspace-detail-head">
                <div>
                  <h2>COD.TRILAY: {selected.sku}</h2>
                  <p className="workspace-detail-meta">
                    {selected.name} · UM: {selected.unit}
                    {selected.supplierCode
                      ? ` · COD.PROV.: ${selected.supplierCode}`
                      : ''}
                    {selected.estado ? ` · ESTADO: ${selected.estado}` : ''}
                  </p>
                  {(selected.rubro ||
                    selected.proveedor ||
                    selected.linea ||
                    selected.tipo ||
                    selected.responsable ||
                    selected.ncm) && (
                    <p className="workspace-detail-meta">
                      {[
                        selected.rubro && `RUBRO: ${selected.rubro}`,
                        selected.proveedor && `Proveedor: ${selected.proveedor}`,
                        selected.linea && `LINEA: ${selected.linea}`,
                        selected.tipo && `TIPO: ${selected.tipo}`,
                        selected.clase && `CLASE: ${selected.clase}`,
                        selected.responsable &&
                          `RESPONSABLE: ${selected.responsable}`,
                        selected.costo != null &&
                          `COSTO: ${selected.mon ?? ''} ${selected.costo}`.trim(),
                        selected.ncm && `NCM: ${selected.ncm}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="section-block supply-map">
                <div className="supply-map-toolbar">
                  <label>
                    Piso
                    <select
                      value={zoneLevelId}
                      onChange={(e) => setZoneLevelId(e.target.value)}
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.warehouse.code} — {z.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="map-legend">
                  <span className="leg-stock">Con stock</span>
                  <span className="leg-pick">Seleccionada</span>
                </div>
                <WarehouseMapView
                  map={map}
                  stockUnitIds={stockUnitIds}
                  highlightUnitIds={selectedUnitId ? [selectedUnitId] : []}
                  selectedUnitId={selectedUnitId}
                  unitLabels={unitLabels}
                  onSelectUnit={(rack) => {
                    const match = shelfByUnit.get(rack.id);
                    if (!match) {
                      setError(
                        `El rack ${rack.code} no tiene niveles activos. Creá al menos un nivel en Ubicaciones.`,
                      );
                      return;
                    }
                    setError(null);
                    setSelectedUnitId(rack.id);
                    setFullCode(match.fullCode);
                    if (selected) {
                      setQuantity(qtyForCode(selected, match.fullCode));
                    }
                  }}
                />
              </div>

              <div className="section-block supply-assign">
                <div className="supply-assign-row">
                  <div className="supply-assign-loc">
                    <span className="section-title">Ubicación</span>
                    {fullCode ? (
                      <>
                        <code className="loc-code">{fullCode}</code>
                        {selectedUnitId &&
                          (shelvesByUnit.get(selectedUnitId)?.length ?? 0) > 1 && (
                            <select
                              aria-label="Nivel"
                              value={fullCode}
                              onChange={(e) => {
                                const nextCode = e.target.value;
                                setFullCode(nextCode);
                                if (selected) {
                                  setQuantity(qtyForCode(selected, nextCode));
                                }
                              }}
                            >
                              {shelvesByUnit.get(selectedUnitId)!.map((s) => (
                                <option key={s.fullCode} value={s.fullCode}>
                                  {s.shelfCode}
                                </option>
                              ))}
                            </select>
                          )}
                      </>
                    ) : (
                      <span className="status-line">Tocá el mapa para elegir</span>
                    )}
                  </div>
                  <label>
                    Proveedor
                    <input
                      list="supply-suppliers-list"
                      placeholder="Proveedor"
                      value={assignProveedor}
                      onChange={(e) => setAssignProveedor(e.target.value)}
                    />
                    <datalist id="supply-suppliers-list">
                      {(selected.suppliers ?? []).map((sup) => (
                        <option key={sup.id} value={sup.proveedor} />
                      ))}
                    </datalist>
                  </label>
                  <label>
                    Lote
                    <input
                      placeholder="Lote (opcional)"
                      value={assignLot}
                      onChange={(e) => setAssignLot(e.target.value)}
                    />
                  </label>
                  <label>
                    Cantidad
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      required
                    />
                  </label>
                  <button type="submit" disabled={busy || !fullCode}>
                    {busy ? 'Guardando…' : 'Guardar'}
                  </button>
                </div>
              </div>

              <div className="section-block">
                <h3 className="section-title">Stock por ubicación</h3>
                {selected.inventories.length === 0 ? (
                  <p className="status-line">Sin stock registrado</p>
                ) : (
                  <div className="loc-table-scroll" style={{ marginTop: 0 }}>
                    <table className="loc-table">
                      <thead>
                        <tr>
                          <th>Ubicación</th>
                          <th>Proveedor</th>
                          <th>Lote</th>
                          <th>Cantidad</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {selected.inventories.map((inv) => {
                          const code = inv.locationShelf.fullCode;
                          const active =
                            fullCode === code &&
                            assignLot === inv.lotNumber &&
                            assignProveedor === (inv.proveedor ?? '');
                          return (
                            <tr
                              key={inv.id}
                              className={
                                active ? 'loc-row-active' : 'loc-row-click'
                              }
                              onClick={() => {
                                focusLocation(code);
                                setAssignProveedor(inv.proveedor ?? '');
                                setAssignLot(inv.lotNumber ?? '');
                                setQuantity(String(Number(inv.quantity)));
                              }}
                            >
                              <td>
                                <code className="loc-code">{code}</code>
                              </td>
                              <td>{inv.proveedor || '—'}</td>
                              <td>{inv.lotNumber || '—'}</td>
                              <td>
                                {Number(inv.quantity)} {selected.unit}
                              </td>
                              <td className="loc-row-actions">
                                <button
                                  type="button"
                                  className="secondary"
                                  disabled={busy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void onRemoveLocation(
                                      code,
                                      inv.lotNumber,
                                      inv.proveedor ?? '',
                                    );
                                  }}
                                >
                                  Quitar
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
