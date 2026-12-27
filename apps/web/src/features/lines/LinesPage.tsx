import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createLine,
  fetchLines,
  fetchSupplies,
  removeLineBom,
  updateLine,
  upsertLineBom,
  type LineDto,
  type SupplyDto,
} from '../../shared/api';
import { useRole } from '../../shared/role-context';

export function LinesPage() {
  const { role } = useRole();
  const [lines, setLines] = useState<LineDto[]>([]);
  const [supplies, setSupplies] = useState<SupplyDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [name, setName] = useState('');
  const [active, setActive] = useState(true);
  const [newName, setNewName] = useState('');
  const [supplyId, setSupplyId] = useState('');
  const [baseQty, setBaseQty] = useState('1');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    const [l, s] = await Promise.all([
      fetchLines(role, true),
      fetchSupplies(role),
    ]);
    setLines(l);
    setSupplies(s);
    if (!supplyId && s[0]) setSupplyId(s[0].id);
  }, [role, supplyId]);

  useEffect(() => {
    void load().catch((err) =>
      setError(err instanceof Error ? err.message : 'Error al cargar'),
    );
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter((l) => l.name.toLowerCase().includes(q));
  }, [lines, filter]);

  const selected = lines.find((l) => l.id === selectedId) ?? null;

  function openLine(line: LineDto) {
    setSelectedId(line.id);
    setName(line.name);
    setActive(line.active);
    setMessage(null);
    setError(null);
    setShowCreate(false);
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createLine(role, { name: newName, active: true });
      setNewName('');
      setShowCreate(false);
      await load();
      openLine(created);
      setMessage('Línea creada');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveLine(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateLine(role, selected.id, { name, active });
      await load();
      openLine(updated);
      setMessage('Datos guardados');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onAddBom(e: FormEvent) {
    e.preventDefault();
    if (!selected || !supplyId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await upsertLineBom(role, selected.id, {
        supplyId,
        baseQuantity: Number(baseQty),
      });
      await load();
      openLine(updated);
      setMessage('BOM actualizado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveBom(bomItemId: string) {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await removeLineBom(role, selected.id, bomItemId);
      await load();
      openLine(updated);
      setMessage('Insumo quitado del BOM');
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
          <h1>Líneas</h1>
          <p>Definí cada línea de producción y su BOM de insumos.</p>
        </header>
        <button
          type="button"
          onClick={() => {
            setShowCreate((v) => !v);
            setMessage(null);
          }}
        >
          {showCreate ? 'Cancelar' : 'Nueva línea'}
        </button>
      </div>

      <div className="page-toolbar">
        <input
          className="loc-search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Buscar línea…"
        />
      </div>

      {message && <p className="status-line ok">{message}</p>}
      {error && <p className="status-line error">{error}</p>}

      {showCreate && (
        <form className="panel-form create-drawer" onSubmit={onCreate}>
          <h2 className="section-title">Nueva línea</h2>
          <div className="form-grid">
            <label>
              Nombre
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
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
            <h2>Líneas</h2>
            <span className="workspace-count">{filtered.length}</span>
          </div>
          <div className="workspace-scroll">
            {filtered.length === 0 ? (
              <div className="empty-state">
                <strong>Sin líneas</strong>
                Creá una para armar el BOM.
              </div>
            ) : (
              <ul className="order-list">
                {filtered.map((line) => (
                  <li key={line.id}>
                    <button
                      type="button"
                      className={
                        selectedId === line.id
                          ? 'entity-row active'
                          : 'entity-row'
                      }
                      onClick={() => openLine(line)}
                    >
                      <span className="sku">{line.name}</span>
                      <div className="row-meta">
                        <span className="name">
                          {line.bomItems.length} insumos
                        </span>
                        {!line.active && (
                          <span className="badge warn">Inactiva</span>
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
              <strong>Seleccioná una línea</strong>
              Editás datos y la lista de insumos (BOM).
            </div>
          )}

          {selected && (
            <>
              <form onSubmit={onSaveLine}>
                <div className="workspace-detail-head">
                  <div>
                    <h2>{selected.name}</h2>
                    <p className="workspace-detail-meta">
                      {selected.bomItems.length} insumos en BOM
                      {!selected.active ? ' · Inactiva' : ''}
                    </p>
                  </div>
                  <button type="submit" disabled={busy}>
                    Guardar datos
                  </button>
                </div>

                <div className="section-block">
                  <h3 className="section-title">Datos</h3>
                  <div className="form-grid">
                    <label>
                      Nombre
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Estado
                      <select
                        value={active ? '1' : '0'}
                        onChange={(e) => setActive(e.target.value === '1')}
                      >
                        <option value="1">Activa</option>
                        <option value="0">Inactiva</option>
                      </select>
                    </label>
                  </div>
                </div>
              </form>

              <div className="section-block">
                <h3 className="section-title">BOM — insumos por pedido</h3>
                {selected.bomItems.length === 0 ? (
                  <p className="status-line">Sin insumos. Agregá el primero abajo.</p>
                ) : (
                  <div className="loc-table-scroll" style={{ marginTop: 0 }}>
                    <table className="loc-table">
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Nombre</th>
                          <th>Cant. base</th>
                          <th>Unidad</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.bomItems.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <code className="loc-code">
                                {item.supply.sku}
                              </code>
                            </td>
                            <td>{item.supply.name}</td>
                            <td>
                              <strong>{Number(item.baseQuantity)}</strong>
                            </td>
                            <td>{item.supply.unit}</td>
                            <td>
                              <button
                                type="button"
                                className="secondary"
                                disabled={busy}
                                onClick={() => void onRemoveBom(item.id)}
                              >
                                Quitar
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <form
                  className="panel-form"
                  style={{ marginTop: '0.85rem', boxShadow: 'none' }}
                  onSubmit={onAddBom}
                >
                  <h3 className="section-title">Agregar / actualizar insumo</h3>
                  <div className="form-grid">
                    <label style={{ gridColumn: '1 / -1' }}>
                      Insumo
                      <select
                        value={supplyId}
                        onChange={(e) => setSupplyId(e.target.value)}
                        required
                      >
                        {supplies.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.sku} — {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Cantidad base
                      <input
                        type="number"
                        min={0.0001}
                        step="any"
                        value={baseQty}
                        onChange={(e) => setBaseQty(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !supplyId || supplies.length === 0}
                  >
                    Guardar en BOM
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
