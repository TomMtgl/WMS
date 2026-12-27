import { useCallback, useEffect, useMemo, useState } from 'react';
import { LOCATION_CODE_PLACEHOLDERS } from '@wms/shared';
import {
  ensureLocation,
  fetchLocationTree,
  type LocationTreeNode,
} from '../../shared/api';
import { useRole } from '../../shared/role-context';
import { LocationsMapPanel } from './LocationsMapPanel';

type FlatShelf = {
  fullCode: string;
  warehouse: string;
  warehouseCode: string;
  zone: string;
  zoneCode: string;
  aisle: string;
  aisleCode: string;
  rack: string;
  rackCode: string;
  shelf: string;
  active: boolean;
};

type FormState = {
  warehouseCode: string;
  warehouseName: string;
  zoneCode: string;
  zoneName: string;
  aisleCode: string;
  aisleName: string;
  aisleOrientation: 'VERTICAL' | 'HORIZONTAL';
  unitCode: string;
  unitName: string;
  unitType: 'RACK' | 'CANTILEVER' | 'OTHER';
  shelfCode: string;
};

const STEPS = [
  {
    key: 'warehouse' as const,
    title: 'Almacén',
    codeKey: 'warehouseCode' as const,
    nameKey: 'warehouseName' as const,
  },
  {
    key: 'zone' as const,
    title: 'Piso / Zona',
    codeKey: 'zoneCode' as const,
    nameKey: 'zoneName' as const,
  },
  {
    key: 'aisle' as const,
    title: 'Pasillo',
    codeKey: 'aisleCode' as const,
    nameKey: 'aisleName' as const,
  },
  {
    key: 'unit' as const,
    title: 'Rack',
    codeKey: 'unitCode' as const,
    nameKey: 'unitName' as const,
  },
  {
    key: 'shelf' as const,
    title: 'Nivel',
    codeKey: 'shelfCode' as const,
    nameKey: null,
  },
];

const EMPTY: FormState = {
  warehouseCode: '',
  warehouseName: '',
  zoneCode: '',
  zoneName: '',
  aisleCode: '',
  aisleName: '',
  aisleOrientation: 'VERTICAL',
  unitCode: '',
  unitName: '',
  unitType: 'RACK',
  shelfCode: '',
};

function flattenTree(tree: LocationTreeNode[]): FlatShelf[] {
  const rows: FlatShelf[] = [];
  for (const wh of tree) {
    for (const zone of wh.zoneLevels) {
      for (const aisle of zone.aisles) {
        for (const unit of aisle.storageUnits) {
          for (const shelf of unit.shelves) {
            rows.push({
              fullCode: shelf.fullCode,
              warehouse: wh.name,
              warehouseCode: wh.code,
              zone: zone.name,
              zoneCode: zone.code,
              aisle: aisle.name,
              aisleCode: aisle.code,
              rack: unit.name,
              rackCode: unit.code,
              shelf: shelf.code,
              active: shelf.active,
            });
          }
        }
      }
    }
  }
  return rows.sort((a, b) => a.fullCode.localeCompare(b.fullCode));
}

function previewCode(form: FormState): string {
  const parts = [
    form.warehouseCode,
    form.zoneCode,
    form.aisleCode,
    form.unitCode,
    form.shelfCode,
  ]
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  return parts.length ? parts.join('-') : '—';
}

export function LocationsPage() {
  const { role } = useRole();
  const [mode, setMode] = useState<'list' | 'create' | 'map'>('list');
  const [tree, setTree] = useState<LocationTreeNode[]>([]);
  const [filter, setFilter] = useState('');
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchLocationTree(role, true);
      setTree(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar');
    }
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => flattenTree(tree), [tree]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.fullCode.toLowerCase().includes(q) ||
        r.warehouse.toLowerCase().includes(q) ||
        r.zone.toLowerCase().includes(q) ||
        r.aisle.toLowerCase().includes(q) ||
        r.rack.toLowerCase().includes(q),
    );
  }, [rows, filter]);

  const existingOptions = useMemo(() => {
    const warehouses = new Map<string, string>();
    const zones = new Map<string, string>();
    const aisles = new Map<string, string>();
    const units = new Map<string, string>();

    for (const r of rows) {
      warehouses.set(r.warehouseCode, r.warehouse);
      if (r.warehouseCode === form.warehouseCode.toUpperCase()) {
        zones.set(r.zoneCode, r.zone);
      }
      if (
        r.warehouseCode === form.warehouseCode.toUpperCase() &&
        r.zoneCode === form.zoneCode.toUpperCase()
      ) {
        aisles.set(r.aisleCode, r.aisle);
      }
      if (
        r.warehouseCode === form.warehouseCode.toUpperCase() &&
        r.zoneCode === form.zoneCode.toUpperCase() &&
        r.aisleCode === form.aisleCode.toUpperCase()
      ) {
        units.set(r.rackCode, r.rack);
      }
    }
    return { warehouses, zones, aisles, units };
  }, [rows, form.warehouseCode, form.zoneCode, form.aisleCode]);

  function startCreate() {
    setMode('create');
    setStep(0);
    setForm(EMPTY);
    setMessage(null);
    setError(null);
  }

  function pickExisting(
    codeKey: keyof FormState,
    nameKey: keyof FormState | null,
    code: string,
    name: string,
  ) {
    setForm((f) => ({
      ...f,
      [codeKey]: code,
      ...(nameKey ? { [nameKey]: name } : {}),
    }));
  }

  async function submitCreate() {
    const required = [
      form.warehouseCode,
      form.zoneCode,
      form.aisleCode,
      form.unitCode,
      form.shelfCode,
    ];
    if (required.some((v) => !v.trim())) {
      setError('Faltan niveles');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await ensureLocation(role, {
        warehouseCode: form.warehouseCode.trim().toUpperCase(),
        warehouseName: form.warehouseName.trim() || form.warehouseCode,
        zoneCode: form.zoneCode.trim().toUpperCase(),
        zoneName: form.zoneName.trim() || form.zoneCode,
        aisleCode: form.aisleCode.trim().toUpperCase(),
        aisleName: form.aisleName.trim() || form.aisleCode,
        aisleOrientation: form.aisleOrientation,
        unitCode: form.unitCode.trim().toUpperCase(),
        unitName: form.unitName.trim() || form.unitCode,
        unitType: form.unitType,
        shelfCode: form.shelfCode.trim().toUpperCase(),
        warehouseSort: 1,
        zoneSort: 1,
        aisleSort: 1,
        unitSort: 1,
        shelfSort: 1,
      });
      setMessage(`Creado: ${res.fullCode}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  }

  const current = STEPS[step];
  const preview = previewCode(form);

  return (
    <section className="loc-page">
      <header className="page-header">
        <h1>Ubicaciones</h1>
      </header>

      <div className="loc-tabs">
        <button
          type="button"
          className={mode === 'list' ? 'loc-tab active' : 'loc-tab'}
          onClick={() => setMode('list')}
        >
          Ver
        </button>
        <button
          type="button"
          className={mode === 'create' ? 'loc-tab active' : 'loc-tab'}
          onClick={startCreate}
        >
          Nueva
        </button>
        <button
          type="button"
          className={mode === 'map' ? 'loc-tab active' : 'loc-tab'}
          onClick={() => setMode('map')}
        >
          Mapa
        </button>
      </div>

      {message && <p className="status-line ok">{message}</p>}
      {error && <p className="status-line error">{error}</p>}

      {mode === 'map' && <LocationsMapPanel />}

      {mode === 'list' && (
        <div className="loc-list-wrap">
          <div className="loc-list-toolbar">
            <input
              className="loc-search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar"
              aria-label="Filtrar"
            />
            <span className="loc-count">
              {filtered.length}/{rows.length}
            </span>
            <button type="button" onClick={startCreate}>
              + Nueva
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="status-line">Sin ubicaciones</p>
          ) : (
            <div className="loc-table-scroll">
              <table className="loc-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Almacén</th>
                    <th>Piso</th>
                    <th>Pasillo</th>
                    <th>Rack</th>
                    <th>Nivel</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr
                      key={r.fullCode}
                      className={!r.active ? 'inactive' : undefined}
                    >
                      <td>
                        <code className="loc-code">{r.fullCode}</code>
                      </td>
                      <td>
                        <span className="loc-cell-main">{r.warehouse}</span>
                        <span className="loc-cell-sub">{r.warehouseCode}</span>
                      </td>
                      <td>
                        <span className="loc-cell-main">{r.zone}</span>
                        <span className="loc-cell-sub">{r.zoneCode}</span>
                      </td>
                      <td>
                        <span className="loc-cell-main">{r.aisle}</span>
                        <span className="loc-cell-sub">{r.aisleCode}</span>
                      </td>
                      <td>
                        <span className="loc-cell-main">{r.rack}</span>
                        <span className="loc-cell-sub">{r.rackCode}</span>
                      </td>
                      <td>
                        <span className="loc-cell-main">{r.shelf}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {mode === 'create' && (
        <div className="loc-create">
          <div className="loc-path-preview">
            <div className="loc-path-code">{preview}</div>
            <div className="loc-breadcrumb">
              {STEPS.map((s, i) => {
                const code = form[s.codeKey]?.trim().toUpperCase();
                return (
                  <button
                    key={s.key}
                    type="button"
                    className={
                      i === step
                        ? 'loc-crumb active'
                        : code
                          ? 'loc-crumb done'
                          : 'loc-crumb'
                    }
                    onClick={() => setStep(i)}
                  >
                    <span className="loc-crumb-n">{i + 1}</span>
                    <span className="loc-crumb-t">{s.title}</span>
                    <span className="loc-crumb-c">{code || '…'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="loc-step-card">
            <h2>
              {step + 1}. {current.title}
            </h2>

            <div className="loc-step-fields">
              <label>
                Código
                <input
                  autoFocus
                  value={form[current.codeKey]}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      [current.codeKey]: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder={
                    current.key === 'warehouse'
                      ? LOCATION_CODE_PLACEHOLDERS.warehouse
                      : current.key === 'zone'
                        ? LOCATION_CODE_PLACEHOLDERS.zone
                        : current.key === 'aisle'
                          ? LOCATION_CODE_PLACEHOLDERS.aisle
                          : current.key === 'unit'
                            ? form.unitType === 'CANTILEVER'
                              ? LOCATION_CODE_PLACEHOLDERS.unitCantilever
                              : form.unitType === 'OTHER'
                                ? LOCATION_CODE_PLACEHOLDERS.unitOther
                                : LOCATION_CODE_PLACEHOLDERS.unitRack
                            : LOCATION_CODE_PLACEHOLDERS.shelf
                  }
                />
              </label>
              {current.nameKey && (
                <label>
                  Nombre
                  <input
                    value={form[current.nameKey]}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        [current.nameKey!]: e.target.value,
                      }))
                    }
                  />
                </label>
              )}
              {current.key === 'aisle' && (
                <label>
                  Orientación
                  <select
                    value={form.aisleOrientation}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        aisleOrientation: e.target.value as
                          | 'VERTICAL'
                          | 'HORIZONTAL',
                      }))
                    }
                  >
                    <option value="VERTICAL">Vertical</option>
                    <option value="HORIZONTAL">Horizontal</option>
                  </select>
                </label>
              )}
              {current.key === 'unit' && (
                <label>
                  Tipo
                  <select
                    value={form.unitType}
                    onChange={(e) => {
                      const unitType = e.target.value as
                        | 'RACK'
                        | 'CANTILEVER'
                        | 'OTHER';
                      setForm((f) => ({
                        ...f,
                        unitType,
                        unitCode:
                          unitType === 'CANTILEVER'
                            ? f.unitCode.replace(/^R/i, 'C') || 'C1'
                            : unitType === 'RACK'
                              ? f.unitCode.replace(/^C/i, 'R') || 'R1'
                              : f.unitCode,
                      }));
                    }}
                  >
                    <option value="RACK">Rack (R…)</option>
                    <option value="CANTILEVER">Cantilever (C…)</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </label>
              )}
            </div>

            <ExistingChips
              step={step}
              form={form}
              options={existingOptions}
              onPick={pickExisting}
            />

            <div className="loc-step-actions">
              <button
                type="button"
                className="secondary"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                Anterior
              </button>
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  disabled={!form[current.codeKey].trim()}
                  onClick={() => setStep((s) => s + 1)}
                >
                  Siguiente
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading || !form.shelfCode.trim()}
                  onClick={() => void submitCreate()}
                >
                  {loading ? 'Guardando…' : 'Guardar'}
                </button>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => setMode('list')}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function ExistingChips({
  step,
  form,
  options,
  onPick,
}: {
  step: number;
  form: FormState;
  options: {
    warehouses: Map<string, string>;
    zones: Map<string, string>;
    aisles: Map<string, string>;
    units: Map<string, string>;
  };
  onPick: (
    codeKey: keyof FormState,
    nameKey: keyof FormState | null,
    code: string,
    name: string,
  ) => void;
}) {
  let entries: Array<[string, string]> = [];
  let codeKey: keyof FormState = 'warehouseCode';
  let nameKey: keyof FormState | null = 'warehouseName';

  if (step === 0) {
    entries = [...options.warehouses.entries()];
  } else if (step === 1) {
    entries = [...options.zones.entries()];
    codeKey = 'zoneCode';
    nameKey = 'zoneName';
  } else if (step === 2) {
    entries = [...options.aisles.entries()];
    codeKey = 'aisleCode';
    nameKey = 'aisleName';
  } else if (step === 3) {
    entries = [...options.units.entries()];
    codeKey = 'unitCode';
    nameKey = 'unitName';
  } else {
    return null;
  }

  if (!entries.length) return null;

  return (
    <div className="loc-chips">
      <div className="loc-chips-row">
        {entries.map(([code, name]) => (
          <button
            key={code}
            type="button"
            className={
              form[codeKey].toUpperCase() === code
                ? 'loc-chip active'
                : 'loc-chip'
            }
            onClick={() => onPick(codeKey, nameKey, code, name)}
          >
            <strong>{code}</strong>
            <span>{name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
