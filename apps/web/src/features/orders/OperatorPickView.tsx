import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { PickingRouteDto } from '@wms/shared';
import type { OrderFloorMapDto } from '../../shared/api';
import { playErrorBeep, playSuccessBeep } from '../../shared/audio-feedback';
import { useBarcodeScanner } from '../../shared/use-barcode-scanner';
import { WarehouseMapView } from '../map/WarehouseMapView';

function routeFingerprint(route: PickingRouteDto): string {
  return route.stops
    .map(
      (s) =>
        `${s.sequence}|${s.fullCode}|${s.sku}|${s.quantity}|${s.orderItemId}`,
    )
    .join(';');
}

function hashFingerprint(fp: string): string {
  let h = 0;
  for (let i = 0; i < fp.length; i += 1) {
    h = (Math.imul(31, h) + fp.charCodeAt(i)) | 0;
  }
  return String(h);
}

function storageKey(orderId: string, fp: string) {
  return `wms-operator-pick:${orderId}:${hashFingerprint(fp)}`;
}

function loadDone(orderId: string, fp: string): Set<number> {
  try {
    const raw = sessionStorage.getItem(storageKey(orderId, fp));
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as number[];
    return new Set(arr.filter((n) => Number.isFinite(n)));
  } catch {
    return new Set();
  }
}

function saveDone(orderId: string, fp: string, done: Set<number>) {
  sessionStorage.setItem(storageKey(orderId, fp), JSON.stringify([...done]));
}

type Props = {
  route: PickingRouteDto;
  floors: OrderFloorMapDto[];
  lineName: string;
  onExit: () => void;
};

export function OperatorPickView({ route, floors, lineName, onExit }: Props) {
  const stops = route.stops;
  const fingerprint = useMemo(() => routeFingerprint(route), [route]);
  const [done, setDone] = useState(() =>
    loadDone(route.orderId, fingerprint),
  );

  useEffect(() => {
    setDone(loadDone(route.orderId, fingerprint));
  }, [route.orderId, fingerprint]);

  useEffect(() => {
    saveDone(route.orderId, fingerprint, done);
  }, [route.orderId, fingerprint, done]);

  const pending = useMemo(
    () => stops.filter((s) => !done.has(s.sequence)),
    [stops, done],
  );
  const current = pending[0] ?? null;
  const upcoming = pending[1] ?? null;
  const finished = pending.length === 0 && stops.length > 0;
  const progress = stops.length ? done.size / stops.length : 0;

  const floor = useMemo(() => {
    if (!current) return floors[0] ?? null;
    return (
      floors.find((f) => f.map.zoneLevelId === current.zoneLevelId) ??
      floors[0] ??
      null
    );
  }, [floors, current]);

  const floorStops = useMemo(() => {
    if (!floor) return stops;
    return stops.filter((s) => s.zoneLevelId === floor.map.zoneLevelId);
  }, [stops, floor]);

  const [scanMessage, setScanMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [manualInput, setManualInput] = useState('');

  const confirmStop = useCallback(() => {
    if (!current) return;
    setDone((prev) => new Set(prev).add(current.sequence));
    setScanMessage(null);
    setManualInput('');
  }, [current]);

  const handleScan = useCallback(
    (code: string) => {
      if (!current) return;
      const clean = code.trim().toUpperCase();
      if (!clean) return;

      const expectedFull = current.fullCode.toUpperCase();
      const expectedSku = current.sku.toUpperCase();
      const expectedRack = current.storageUnitCode.toUpperCase();

      const isMatch =
        clean === expectedFull ||
        clean === expectedSku ||
        clean === expectedRack ||
        clean.endsWith(`-${expectedRack}`) ||
        expectedFull.includes(clean);

      if (isMatch) {
        playSuccessBeep();
        setScanMessage({
          text: `¡Validado! Código escaneado: ${clean}`,
          isError: false,
        });
        confirmStop();
      } else {
        playErrorBeep();
        setScanMessage({
          text: `Código "${clean}" erróneo. Ubicación requerida: ${current.fullCode} (Rack ${current.storageUnitCode})`,
          isError: true,
        });
      }
    },
    [current, confirmStop],
  );

  useBarcodeScanner({
    onScan: handleScan,
    enabled: !finished && !!current,
  });

  function undoLast() {
    if (!done.size) return;
    const lastSeq = Math.max(...done);
    setDone((prev) => {
      const next = new Set(prev);
      next.delete(lastSeq);
      return next;
    });
    setScanMessage(null);
  }

  function resetProgress() {
    setDone(new Set());
    setScanMessage(null);
    sessionStorage.removeItem(storageKey(route.orderId, fingerprint));
  }

  function onManualScanSubmit(e: FormEvent) {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleScan(manualInput);
  }

  return (
    <div className="operator-pick">
      <header className="operator-pick-head">
        <div>
          <p className="operator-pick-kicker">Modo operador</p>
          <h2>{lineName}</h2>
          <p className="workspace-detail-meta">
            {finished
              ? 'Recorrido completo'
              : `Parada ${done.size + 1} de ${stops.length}`}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="secondary" onClick={onExit}>
            Volver al pedido
          </button>
        </div>
      </header>

      <div
        className="operator-pick-progress"
        role="progressbar"
        aria-valuenow={done.size}
        aria-valuemin={0}
        aria-valuemax={stops.length}
      >
        <div style={{ width: `${progress * 100}%` }} />
      </div>

      {finished ? (
        <div className="operator-pick-done">
          <strong>Listo</strong>
          <p>
            Confirmaste las {stops.length} paradas. El pedido no avanzó de
            estado: eso sigue en armado / revisión.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={resetProgress}>
              Reiniciar recorrido
            </button>
            <button type="button" onClick={onExit}>
              Volver al pedido
            </button>
          </div>
        </div>
      ) : current ? (
        <div className="operator-pick-body">
          <div className="operator-pick-card">
            <div className="operator-pick-card-top">
              <span className="operator-pick-seq">#{current.sequence}</span>
              <span className="scanner-active-pill" title="Lector de código activo">
                <span className="scanner-dot" /> Lector activo
              </span>
            </div>

            <p className="operator-pick-goto">Andá a</p>
            <code className="operator-pick-code">{current.fullCode}</code>
            <p className="operator-pick-zone">
              {current.zoneCode} · rack {current.storageUnitCode}
            </p>
            <div className="operator-pick-item">
              <div className="sku">{current.sku}</div>
              <div className="name">{current.name}</div>
            </div>
            <div className="operator-pick-qty">
              Tomá <strong>{current.quantity}</strong> {current.unit}
            </div>

            {/* Barcode scanner box */}
            <div className="operator-scan-box">
              <form onSubmit={onManualScanSubmit} className="operator-scan-form">
                <input
                  type="text"
                  className="operator-scan-input"
                  placeholder="Escanear ubicación o SKU…"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="operator-scan-btn">
                  Validar
                </button>
              </form>

              {scanMessage && (
                <div
                  className={
                    scanMessage.isError
                      ? 'operator-scan-msg error'
                      : 'operator-scan-msg ok'
                  }
                >
                  {scanMessage.text}
                </div>
              )}

              <div className="operator-scan-quick">
                <button
                  type="button"
                  className="linkish-subtle"
                  onClick={() => handleScan(current.fullCode)}
                  title="Simula disparar el lector sobre la etiqueta del rack"
                >
                  Simular escaneo de {current.storageUnitCode}
                </button>
              </div>
            </div>

            <div className="operator-pick-actions">
              <button
                type="button"
                className="secondary operator-pick-confirm"
                onClick={confirmStop}
              >
                Confirmar sin escanear
              </button>
              {done.size > 0 && (
                <button
                  type="button"
                  className="secondary operator-pick-undo"
                  onClick={undoLast}
                >
                  Deshacer última
                </button>
              )}
            </div>
          </div>

          <div className="operator-pick-side">
            {floor && (
              <div className="operator-pick-map">
                <WarehouseMapView
                  map={floor.map}
                  highlightUnitIds={[current.storageUnitId]}
                  selectedUnitId={current.storageUnitId}
                  unitLabels={{
                    [current.storageUnitId]: String(current.sequence),
                  }}
                  routeStops={floorStops}
                />
              </div>
            )}
            {upcoming ? (
              <div className="operator-pick-next">
                <span className="section-title">Siguiente</span>
                <div className="sku">
                  #{upcoming.sequence} · {upcoming.sku}
                </div>
                <code className="full-code">{upcoming.fullCode}</code>
                <div className="name">
                  {upcoming.quantity} {upcoming.unit}
                </div>
              </div>
            ) : (
              <p className="status-line">Última parada del recorrido</p>
            )}
          </div>
        </div>
      ) : (
        <p className="status-line">Sin paradas en el recorrido</p>
      )}
    </div>
  );
}
