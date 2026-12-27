import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  WarehouseMapAisleDto,
  WarehouseMapDto,
  WarehouseMapRackDto,
} from '@wms/shared';
import {
  clearZoneEntrance,
  createAisle,
  createStorageUnit,
  fetchFloorMap,
  fetchZoneLevels,
  updateAisleMap,
  updateStorageUnitMap,
  updateZoneEntrance,
  type ZoneLevelOption,
} from '../../shared/api';
import { useRole } from '../../shared/role-context';
import { WarehouseMapView } from '../map/WarehouseMapView';

type PlaceMode = 'aisle' | 'rack' | 'entrance';

export function LocationsMapPanel() {
  const { role } = useRole();
  const [zones, setZones] = useState<ZoneLevelOption[]>([]);
  const [zoneLevelId, setZoneLevelId] = useState('');
  const [map, setMap] = useState<WarehouseMapDto | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedAisleId, setSelectedAisleId] = useState<string | null>(null);
  const [selectedEntrance, setSelectedEntrance] = useState(false);
  const [placeMode, setPlaceMode] = useState<PlaceMode>('aisle');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newAisleCode, setNewAisleCode] = useState('');
  const [newAisleOrientation, setNewAisleOrientation] = useState<
    'VERTICAL' | 'HORIZONTAL'
  >('VERTICAL');
  const [newRackAisleId, setNewRackAisleId] = useState('');
  const [newRackCode, setNewRackCode] = useState('');
  const [newRackType, setNewRackType] = useState<
    'RACK' | 'CANTILEVER' | 'OTHER'
  >('RACK');
  const [editW, setEditW] = useState('62');
  const [editH, setEditH] = useState('114');
  const [editType, setEditType] = useState<'RACK' | 'CANTILEVER' | 'OTHER'>(
    'RACK',
  );
  const [editAisleId, setEditAisleId] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editAisleW, setEditAisleW] = useState('90');
  const [editAisleH, setEditAisleH] = useState('420');
  const [editAisleOrientation, setEditAisleOrientation] = useState<
    'VERTICAL' | 'HORIZONTAL'
  >('VERTICAL');
  const pendingDrag = useRef<
    | { kind: 'rack'; id: string; x: number; y: number }
    | { kind: 'aisle'; id: string; x: number; y: number }
    | { kind: 'entrance'; x: number; y: number }
    | { kind: 'rack-size'; id: string; w: number; h: number }
    | { kind: 'aisle-size'; id: string; w: number; h: number }
    | null
  >(null);

  const loadMap = useCallback(
    async (id: string) => {
      const data = await fetchFloorMap(role, id);
      setMap((prev) => {
        // Ignore stale responses when the floor selection changed mid-flight.
        if (zoneLevelId && id !== zoneLevelId) return prev;
        return data;
      });
      return data;
    },
    [role, zoneLevelId],
  );

  useEffect(() => {
    void fetchZoneLevels(role)
      .then((z) => {
        setZones(z);
        if (z[0]) {
          setZoneLevelId((prev) => prev || z[0].id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, [role]);

  useEffect(() => {
    if (!zoneLevelId) return;
    let cancelled = false;
    void fetchFloorMap(role, zoneLevelId)
      .then((data) => {
        if (!cancelled) setMap(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error mapa');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [zoneLevelId, role]);

  const saveRack = useCallback(
    async (unitId: string, x: number, y: number) => {
      setBusy(true);
      setError(null);
      try {
        await updateStorageUnitMap(role, unitId, { mapX: x, mapY: y });
        await loadMap(zoneLevelId);
        setMessage('Guardado');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setBusy(false);
      }
    },
    [role, zoneLevelId, loadMap],
  );

  const saveAisle = useCallback(
    async (aisleId: string, x: number, y: number) => {
      setBusy(true);
      setError(null);
      try {
        await updateAisleMap(role, aisleId, { mapX: x, mapY: y });
        await loadMap(zoneLevelId);
        setMessage('Guardado');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setBusy(false);
      }
    },
    [role, zoneLevelId, loadMap],
  );

  const saveEntrance = useCallback(
    async (x: number, y: number) => {
      if (!zoneLevelId) return;
      setBusy(true);
      setError(null);
      try {
        const updated = await updateZoneEntrance(role, zoneLevelId, {
          entranceX: x,
          entranceY: y,
        });
        setMap(updated);
        setMessage('Entrada guardada');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setBusy(false);
      }
    },
    [role, zoneLevelId],
  );

  const saveRackSize = useCallback(
    async (unitId: string, w: number, h: number) => {
      setBusy(true);
      setError(null);
      try {
        await updateStorageUnitMap(role, unitId, { mapW: w, mapH: h });
        await loadMap(zoneLevelId);
        setMessage('Tamaño guardado');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setBusy(false);
      }
    },
    [role, zoneLevelId, loadMap],
  );

  const saveAisleSize = useCallback(
    async (aisleId: string, w: number, h: number) => {
      setBusy(true);
      setError(null);
      try {
        await updateAisleMap(role, aisleId, { mapW: w, mapH: h });
        await loadMap(zoneLevelId);
        setMessage('Tamaño guardado');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setBusy(false);
      }
    },
    [role, zoneLevelId, loadMap],
  );

  const persistDrag = useCallback(() => {
    const drag = pendingDrag.current;
    if (!drag) return;
    pendingDrag.current = null;
    if (drag.kind === 'rack') void saveRack(drag.id, drag.x, drag.y);
    else if (drag.kind === 'aisle') void saveAisle(drag.id, drag.x, drag.y);
    else if (drag.kind === 'rack-size') void saveRackSize(drag.id, drag.w, drag.h);
    else if (drag.kind === 'aisle-size')
      void saveAisleSize(drag.id, drag.w, drag.h);
    else void saveEntrance(drag.x, drag.y);
  }, [saveRack, saveAisle, saveRackSize, saveAisleSize, saveEntrance]);

  useEffect(() => {
    window.addEventListener('mouseup', persistDrag);
    return () => window.removeEventListener('mouseup', persistDrag);
  }, [persistDrag]);

  const unplacedAisles = useMemo(
    () => map?.aisles.filter((a) => a.mapX == null || a.mapY == null) ?? [],
    [map],
  );
  const unplacedRacks = useMemo(
    () => map?.racks.filter((r) => r.mapX == null || r.mapY == null) ?? [],
    [map],
  );

  const selectedRack =
    map?.racks.find((r) => r.id === selectedUnitId) ?? null;
  const selectedAisle =
    map?.aisles.find((a) => a.id === selectedAisleId) ?? null;
  const aisleOptions = map?.aisles ?? [];

  useEffect(() => {
    if (!selectedRack || placeMode !== 'rack') return;
    setEditW(String(Math.round(selectedRack.mapW)));
    setEditH(String(Math.round(selectedRack.mapH)));
    setEditType(selectedRack.unitType);
    setEditAisleId(selectedRack.aisleId);
    setEditCode(selectedRack.code);
  }, [selectedRack, placeMode]);

  useEffect(() => {
    if (!selectedAisle || placeMode !== 'aisle') return;
    setEditAisleW(String(Math.round(selectedAisle.mapW)));
    setEditAisleH(String(Math.round(selectedAisle.mapH)));
    setEditAisleOrientation(selectedAisle.orientation);
  }, [selectedAisle, placeMode]);

  useEffect(() => {
    if (!map) return;
    if (newRackAisleId && map.aisles.some((a) => a.id === newRackAisleId)) {
      return;
    }
    const preferred =
      (selectedAisleId && map.aisles.find((a) => a.id === selectedAisleId)) ||
      map.aisles[0];
    setNewRackAisleId(preferred?.id ?? '');
  }, [map, selectedAisleId, newRackAisleId]);

  function onPlaceAt(x: number, y: number) {
    if (!map) return;
    if (placeMode === 'entrance') {
      setMap({ ...map, entranceX: x, entranceY: y });
      setSelectedEntrance(true);
      setSelectedUnitId(null);
      setSelectedAisleId(null);
      void saveEntrance(x, y);
      return;
    }
    if (placeMode === 'aisle') {
      if (!selectedAisleId) return;
      const aisle = map.aisles.find((a) => a.id === selectedAisleId);
      if (!aisle) return;
      const nx = Math.max(0, x - aisle.mapW / 2);
      const ny = Math.max(0, y - aisle.mapH / 2);
      setMap({
        ...map,
        aisles: map.aisles.map((a) =>
          a.id === selectedAisleId ? { ...a, mapX: nx, mapY: ny } : a,
        ),
      });
      void saveAisle(selectedAisleId, nx, ny);
      return;
    }
    if (!selectedUnitId) return;
    const rack = map.racks.find((r) => r.id === selectedUnitId);
    if (!rack) return;
    const nx = Math.max(0, x - rack.mapW / 2);
    const ny = Math.max(0, y - rack.mapH / 2);
    setMap({
      ...map,
      racks: map.racks.map((r) =>
        r.id === selectedUnitId ? { ...r, mapX: nx, mapY: ny } : r,
      ),
    });
    void saveRack(selectedUnitId, nx, ny);
  }

  function handleMoveRack(unitId: string, x: number, y: number) {
    pendingDrag.current = { kind: 'rack', id: unitId, x, y };
    if (!map) return;
    setMap({
      ...map,
      racks: map.racks.map((r) =>
        r.id === unitId ? { ...r, mapX: x, mapY: y } : r,
      ),
    });
  }

  function handleMoveAisle(aisleId: string, x: number, y: number) {
    pendingDrag.current = { kind: 'aisle', id: aisleId, x, y };
    if (!map) return;
    setMap({
      ...map,
      aisles: map.aisles.map((a) =>
        a.id === aisleId ? { ...a, mapX: x, mapY: y } : a,
      ),
    });
  }

  function handleMoveEntrance(x: number, y: number) {
    pendingDrag.current = { kind: 'entrance', x, y };
    if (!map) return;
    setMap({ ...map, entranceX: x, entranceY: y });
  }

  function handleResizeRack(unitId: string, w: number, h: number) {
    pendingDrag.current = { kind: 'rack-size', id: unitId, w, h };
    setEditW(String(Math.round(w)));
    setEditH(String(Math.round(h)));
    if (!map) return;
    setMap({
      ...map,
      racks: map.racks.map((r) =>
        r.id === unitId ? { ...r, mapW: w, mapH: h } : r,
      ),
    });
  }

  function handleResizeAisle(aisleId: string, w: number, h: number) {
    pendingDrag.current = { kind: 'aisle-size', id: aisleId, w, h };
    setEditAisleW(String(Math.round(w)));
    setEditAisleH(String(Math.round(h)));
    if (!map) return;
    setMap({
      ...map,
      aisles: map.aisles.map((a) =>
        a.id === aisleId ? { ...a, mapW: w, mapH: h } : a,
      ),
    });
  }

  function previewRackSize(wStr: string, hStr: string) {
    if (!map || !selectedUnitId) return;
    const w = Number(wStr);
    const h = Number(hStr);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 10 || h < 10) return;
    setMap({
      ...map,
      racks: map.racks.map((r) =>
        r.id === selectedUnitId ? { ...r, mapW: w, mapH: h } : r,
      ),
    });
  }

  function previewAisleSize(wStr: string, hStr: string) {
    if (!map || !selectedAisleId) return;
    const w = Number(wStr);
    const h = Number(hStr);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 10 || h < 10) return;
    setMap({
      ...map,
      aisles: map.aisles.map((a) =>
        a.id === selectedAisleId ? { ...a, mapW: w, mapH: h } : a,
      ),
    });
  }

  async function onClearEntrance() {
    if (!zoneLevelId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await clearZoneEntrance(role, zoneLevelId);
      setMap(updated);
      setSelectedEntrance(false);
      setMessage('Entrada eliminada');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveUnitSize(e: FormEvent) {
    e.preventDefault();
    if (!selectedUnitId) return;
    setBusy(true);
    setError(null);
    try {
      await updateStorageUnitMap(role, selectedUnitId, {
        mapW: Number(editW),
        mapH: Number(editH),
        unitType: editType,
        aisleId: editAisleId,
        code: editCode.trim().toUpperCase(),
      });
      await loadMap(zoneLevelId);
      setMessage('Rack actualizado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveAisleSize(e: FormEvent) {
    e.preventDefault();
    if (!selectedAisleId) return;
    setBusy(true);
    setError(null);
    try {
      await updateAisleMap(role, selectedAisleId, {
        mapW: Number(editAisleW),
        mapH: Number(editAisleH),
        orientation: editAisleOrientation,
      });
      await loadMap(zoneLevelId);
      setMessage('Tamaño guardado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onCreateAisle(e: FormEvent) {
    e.preventDefault();
    if (!zoneLevelId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createAisle(role, {
        zoneLevelId,
        code: newAisleCode,
        orientation: newAisleOrientation,
      });
      setNewAisleCode('');
      await loadMap(zoneLevelId);
      setSelectedAisleId((created as { id: string }).id);
      setPlaceMode('aisle');
      setMessage('Pasillo creado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onCreateRack(e: FormEvent) {
    e.preventDefault();
    if (!newRackAisleId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createStorageUnit(role, {
        aisleId: newRackAisleId,
        code: newRackCode,
        unitType: newRackType,
      });
      setNewRackCode('');
      await loadMap(zoneLevelId);
      setSelectedUnitId(created.id);
      setSelectedAisleId(null);
      setPlaceMode('rack');
      setMessage('Rack creado — click en el mapa para ubicarlo');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="loc-map-panel">
      <div className="toolbar">
        <label>
          Piso
          <select
            value={zoneLevelId}
            onChange={(e) => {
              setZoneLevelId(e.target.value);
              setSelectedUnitId(null);
              setSelectedAisleId(null);
              setSelectedEntrance(false);
              setMessage(null);
            }}
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.warehouse.code} — {z.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Colocar
          <select
            value={placeMode}
            onChange={(e) => {
              const mode = e.target.value as PlaceMode;
              setPlaceMode(mode);
              if (mode === 'entrance') {
                setSelectedUnitId(null);
                setSelectedAisleId(null);
                setSelectedEntrance(true);
              } else {
                setSelectedEntrance(false);
              }
            }}
          >
            <option value="aisle">Pasillo</option>
            <option value="rack">Rack</option>
            <option value="entrance">Entrada</option>
          </select>
        </label>
      </div>

      {message && <p className="status-line ok">{message}</p>}
      {error && <p className="status-line error">{error}</p>}

      <div className="map-workspace">
        <WarehouseMapView
          map={map}
          selectedUnitId={selectedUnitId}
          selectedAisleId={selectedAisleId}
          selectedEntrance={selectedEntrance}
          editable
          onSelectUnit={(rack: WarehouseMapRackDto) => {
            setSelectedUnitId(rack.id);
            setSelectedAisleId(null);
            setSelectedEntrance(false);
            setPlaceMode('rack');
          }}
          onSelectAisle={(aisle: WarehouseMapAisleDto) => {
            setSelectedAisleId(aisle.id);
            setSelectedUnitId(null);
            setSelectedEntrance(false);
            setPlaceMode('aisle');
          }}
          onSelectEntrance={() => {
            setSelectedEntrance(true);
            setSelectedUnitId(null);
            setSelectedAisleId(null);
            setPlaceMode('entrance');
          }}
          onPlaceAt={onPlaceAt}
          onMoveUnit={handleMoveRack}
          onMoveAisle={handleMoveAisle}
          onMoveEntrance={handleMoveEntrance}
          onResizeUnit={handleResizeRack}
          onResizeAisle={handleResizeAisle}
          onDragEnd={persistDrag}
        />

        <div className="panel">
          {placeMode === 'entrance' && (
            <div className="map-aisle-create">
              <h2>Entrada / salida</h2>
              <p className="status-line">
                {map?.entranceX != null && map?.entranceY != null
                  ? `Ubicada en (${Math.round(map.entranceX)}, ${Math.round(map.entranceY)}). Arrastrá o clickeá el mapa para moverla.`
                  : 'Clickeá en el mapa para ubicar la entrada del piso.'}
              </p>
              {map?.entranceX != null && map?.entranceY != null && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => void onClearEntrance()}
                >
                  Quitar entrada
                </button>
              )}
            </div>
          )}

          {placeMode === 'aisle' && selectedAisle && (
            <form className="map-aisle-create" onSubmit={onSaveAisleSize}>
              <h2>Pasillo {selectedAisle.code}</h2>
              <div className="form-grid">
                <label>
                  Orientación
                  <select
                    value={editAisleOrientation}
                    onChange={(e) => {
                      const o = e.target.value as 'VERTICAL' | 'HORIZONTAL';
                      setEditAisleOrientation(o);
                      const nextW = o === 'VERTICAL' ? '90' : '520';
                      const nextH = o === 'VERTICAL' ? '420' : '70';
                      setEditAisleW(nextW);
                      setEditAisleH(nextH);
                      previewAisleSize(nextW, nextH);
                    }}
                  >
                    <option value="VERTICAL">Vertical</option>
                    <option value="HORIZONTAL">Horizontal</option>
                  </select>
                </label>
                <label>
                  Ancho
                  <input
                    type="number"
                    min={10}
                    step={1}
                    value={editAisleW}
                    onChange={(e) => {
                      setEditAisleW(e.target.value);
                      previewAisleSize(e.target.value, editAisleH);
                    }}
                    required
                  />
                </label>
                <label>
                  Alto
                  <input
                    type="number"
                    min={10}
                    step={1}
                    value={editAisleH}
                    onChange={(e) => {
                      setEditAisleH(e.target.value);
                      previewAisleSize(editAisleW, e.target.value);
                    }}
                    required
                  />
                </label>
              </div>
              <button type="submit" disabled={busy}>
                Guardar cambios
              </button>
            </form>
          )}

          {placeMode === 'rack' && selectedRack && (
            <form className="map-aisle-create" onSubmit={onSaveUnitSize}>
              <h2>
                {selectedRack.code}{' '}
                <span className="name">({selectedRack.aisleCode})</span>
              </h2>
              <div className="form-grid">
                <label>
                  Pasillo
                  <select
                    value={editAisleId}
                    onChange={(e) => setEditAisleId(e.target.value)}
                  >
                    {(map?.aisles ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Código
                  <input
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Tipo
                  <select
                    value={editType}
                    onChange={(e) => {
                      const t = e.target.value as
                        | 'RACK'
                        | 'CANTILEVER'
                        | 'OTHER';
                      setEditType(t);
                      const nextW =
                        t === 'CANTILEVER' ? '140' : t === 'RACK' ? '62' : '70';
                      const nextH =
                        t === 'CANTILEVER' ? '160' : t === 'RACK' ? '114' : '70';
                      setEditW(nextW);
                      setEditH(nextH);
                      previewRackSize(nextW, nextH);
                    }}
                  >
                    <option value="RACK">Rack</option>
                    <option value="CANTILEVER">Cantilever</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </label>
                <label>
                  Ancho
                  <input
                    type="number"
                    min={10}
                    step={1}
                    value={editW}
                    onChange={(e) => {
                      setEditW(e.target.value);
                      previewRackSize(e.target.value, editH);
                    }}
                    required
                  />
                </label>
                <label>
                  Alto
                  <input
                    type="number"
                    min={10}
                    step={1}
                    value={editH}
                    onChange={(e) => {
                      setEditH(e.target.value);
                      previewRackSize(editW, e.target.value);
                    }}
                    required
                  />
                </label>
              </div>
              <button type="submit" disabled={busy}>
                Guardar cambios
              </button>
            </form>
          )}

          {placeMode === 'aisle' && (
            <form onSubmit={onCreateAisle} className="map-aisle-create">
              <h2>Nuevo pasillo</h2>
              <div className="form-grid">
                <label>
                  Orientación
                  <select
                    value={newAisleOrientation}
                    onChange={(e) =>
                      setNewAisleOrientation(
                        e.target.value as 'VERTICAL' | 'HORIZONTAL',
                      )
                    }
                  >
                    <option value="VERTICAL">Vertical</option>
                    <option value="HORIZONTAL">Horizontal</option>
                  </select>
                </label>
                <label>
                  Código
                  <input
                    value={newAisleCode}
                    onChange={(e) =>
                      setNewAisleCode(e.target.value.toUpperCase())
                    }
                    placeholder="P1"
                    required
                  />
                </label>
              </div>
              <button type="submit" disabled={busy || !zoneLevelId}>
                Crear
              </button>
            </form>
          )}

          {placeMode === 'rack' && (
            <form onSubmit={onCreateRack} className="map-aisle-create">
              <h2>Nuevo rack</h2>
              <div className="form-grid">
                <label>
                  Pasillo
                  <select
                    value={newRackAisleId}
                    onChange={(e) => setNewRackAisleId(e.target.value)}
                    required
                  >
                    {aisleOptions.length === 0 && (
                      <option value="">Sin pasillos</option>
                    )}
                    {aisleOptions.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Tipo
                  <select
                    value={newRackType}
                    onChange={(e) =>
                      setNewRackType(
                        e.target.value as 'RACK' | 'CANTILEVER' | 'OTHER',
                      )
                    }
                  >
                    <option value="RACK">Rack (R…)</option>
                    <option value="CANTILEVER">Cantilever (C…)</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </label>
                <label>
                  Código
                  <input
                    value={newRackCode}
                    onChange={(e) =>
                      setNewRackCode(e.target.value.toUpperCase())
                    }
                    placeholder={
                      newRackType === 'CANTILEVER'
                        ? 'C1'
                        : newRackType === 'OTHER'
                          ? 'X1'
                          : 'R1'
                    }
                    required
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy || !zoneLevelId || !newRackAisleId}
              >
                Crear
              </button>
            </form>
          )}

          <h2 style={{ marginTop: '1.25rem' }}>Pasillos sin posición</h2>
          {unplacedAisles.length === 0 && (
            <p className="status-line">Todos posicionados</p>
          )}
          <ul className="order-list">
            {unplacedAisles.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className={
                    selectedAisleId === a.id ? 'order-row active' : 'order-row'
                  }
                  disabled={busy}
                  onClick={() => {
                    setSelectedAisleId(a.id);
                    setSelectedUnitId(null);
                    setPlaceMode('aisle');
                  }}
                >
                  <span className="sku">{a.code}</span>
                  <span className="name">
                    {a.orientation === 'VERTICAL' ? 'Vertical' : 'Horizontal'}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <h2 style={{ marginTop: '1.25rem' }}>Racks sin posición</h2>
          {unplacedRacks.length === 0 && (
            <p className="status-line">Todos posicionados</p>
          )}
          <ul className="order-list">
            {unplacedRacks.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={
                    selectedUnitId === r.id ? 'order-row active' : 'order-row'
                  }
                  disabled={busy}
                  onClick={() => {
                    setSelectedUnitId(r.id);
                    setSelectedAisleId(null);
                    setPlaceMode('rack');
                  }}
                >
                  <span className="sku">{r.code}</span>
                  <span className="name">
                    {r.aisleCode} · {r.unitType}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
