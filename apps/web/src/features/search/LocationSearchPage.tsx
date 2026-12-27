import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { InventorySearchHitDto } from '@wms/shared';
import {
  fetchFloorMap,
  fetchZoneLevels,
  searchInventory,
  type ZoneLevelOption,
} from '../../shared/api';
import type { WarehouseMapDto } from '@wms/shared';
import { playSuccessBeep } from '../../shared/audio-feedback';
import { useBarcodeScanner } from '../../shared/use-barcode-scanner';
import { useRole } from '../../shared/role-context';
import { WarehouseMapView } from '../map/WarehouseMapView';

export function LocationSearchPage() {
  const { role } = useRole();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<InventorySearchHitDto[] | null>(null);
  const [zones, setZones] = useState<ZoneLevelOption[]>([]);
  const [zoneLevelId, setZoneLevelId] = useState('');
  const [map, setMap] = useState<WarehouseMapDto | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedHitKey, setSelectedHitKey] = useState<string | null>(null);
  const [shelfFilter, setShelfFilter] = useState('');

  useEffect(() => {
    void fetchZoneLevels(role)
      .then((z) => {
        setZones(z);
        setZoneLevelId((prev) => prev || z[0]?.id || '');
      })
      .catch(() => undefined);
  }, [role]);

  useEffect(() => {
    if (!zoneLevelId) {
      setMap(null);
      return;
    }
    void fetchFloorMap(role, zoneLevelId)
      .then(setMap)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Error mapa'),
      );
  }, [role, zoneLevelId]);

  const shelfOptions = useMemo(() => {
    if (!results?.length) return [];
    const unique = [...new Set(results.map((r) => r.location.shelf))];
    return unique.sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
    );
  }, [results]);

  const filteredResults = useMemo(() => {
    if (!results) return null;
    if (!shelfFilter) return results;
    return results.filter((r) => r.location.shelf === shelfFilter);
  }, [results, shelfFilter]);

  const highlightUnitIds = useMemo(() => {
    if (!filteredResults?.length) return [];
    return [
      ...new Set(
        filteredResults
          .filter((r) => r.zoneLevelId === zoneLevelId)
          .map((r) => r.storageUnitId),
      ),
    ];
  }, [filteredResults, zoneLevelId]);

  const doSearch = useCallback(
    async (searchTerm: string, storageUnitId?: string) => {
      const q = searchTerm.trim();
      if (!q && !storageUnitId) {
        setResults([]);
        setShelfFilter('');
        return;
      }

      setQuery(q);
      setShelfFilter('');
      setLoading(true);
      setError(null);
      try {
        const data = await searchInventory(q, role, storageUnitId);
        setResults(data.results);
        if (data.results[0]) {
          setZoneLevelId(data.results[0].zoneLevelId);
          setSelectedUnitId(data.results[0].storageUnitId);
          setSelectedHitKey(hitKey(data.results[0]));
        } else {
          setSelectedUnitId(storageUnitId ?? null);
          setSelectedHitKey(null);
        }
      } catch (err) {
        setResults(null);
        setError(err instanceof Error ? err.message : 'Error de búsqueda');
      } finally {
        setLoading(false);
      }
    },
    [role],
  );

  useBarcodeScanner({
    onScan: (barcode) => {
      playSuccessBeep();
      void doSearch(barcode);
    },
    enabled: true,
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    void doSearch(query);
  }

  return (
    <section>
      <header className="page-header">
        <h1>Búsqueda</h1>
      </header>

      <form className="search-panel" onSubmit={onSubmit}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="SKU, nombre, proveedor o ubicación"
          autoFocus
          aria-label="Búsqueda"
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      <div className="toolbar">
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

      {error && <p className="status-line error">{error}</p>}

      <div className="map-workspace map-workspace--search">
        <WarehouseMapView
          map={map}
          highlightUnitIds={highlightUnitIds}
          selectedUnitId={selectedUnitId}
          onSelectUnit={(rack) => {
            const prefix =
              rack.fullCodes[0]?.split('-').slice(0, -1).join('-') || rack.code;
            void doSearch(prefix, rack.id);
          }}
        />

        <div className="search-results-panel">
          {shelfOptions.length > 0 && (
            <div className="toolbar" style={{ marginBottom: '0.5rem' }}>
              <label>
                Nivel
                <select
                  value={shelfFilter}
                  onChange={(e) => setShelfFilter(e.target.value)}
                >
                  <option value="">Todos ({results?.length ?? 0})</option>
                  {shelfOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {!error && filteredResults && (
            <p className="status-line">{filteredResults.length} resultado(s)</p>
          )}
          {filteredResults && filteredResults.length > 0 && (
            <div className="results">
              {filteredResults.map((hit) => {
                const key = hitKey(hit);
                return (
                  <article
                    key={key}
                    className={
                      selectedHitKey === key
                        ? 'result-row active-hit'
                        : 'result-row'
                    }
                    onClick={() => {
                      setSelectedHitKey(key);
                      setSelectedUnitId(hit.storageUnitId);
                      setZoneLevelId(hit.zoneLevelId);
                    }}
                  >
                    <div>
                      <div className="sku">{hit.sku}</div>
                      <div className="name">{hit.name}</div>
                      {(hit.supplierCode || hit.proveedor || hit.lotNumber) && (
                        <div className="name">
                          {[
                            hit.supplierCode && `COD.PROV.: ${hit.supplierCode}`,
                            hit.proveedor && `Proveedor: ${hit.proveedor}`,
                            hit.lotNumber && `Lote: ${hit.lotNumber}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="hierarchy">
                      {hit.location.warehouse} → {hit.location.zoneLevel} →{' '}
                      {hit.location.aisle} → {hit.location.storageUnit} →{' '}
                      {hit.location.shelf}
                      <div className="full-code">{hit.location.fullCode}</div>
                    </div>
                    <div className="qty">{hit.quantity}</div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function hitKey(hit: InventorySearchHitDto) {
  return `${hit.supplyId}-${hit.location.fullCode}-${hit.lotNumber ?? ''}`;
}
