import { useCallback, useEffect, useState } from 'react';
import { OrderStatus } from '@wms/shared';
import {
  exportTrilay,
  fetchOrders,
  type OrderListItem,
  type TrilayExportPayload,
} from '../../shared/api';
import { useRole } from '../../shared/role-context';

export function TrilayPage() {
  const { role } = useRole();
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [payload, setPayload] = useState<TrilayExportPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const all = await fetchOrders(role);
    setOrders(
      all.filter(
        (o) =>
          o.status === OrderStatus.CONTROL_LINEA ||
          o.status === OrderStatus.EXPORTADO_TRILAY,
      ),
    );
  }, [role]);

  useEffect(() => {
    void load().catch((err) =>
      setError(err instanceof Error ? err.message : 'Error'),
    );
  }, [load]);

  async function onExport(orderId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await exportTrilay(role, orderId);
      setPayload(res);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export fallido');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <header className="page-header">
        <h1>Export Trilay</h1>
      </header>

      {error && <p className="status-line error">{error}</p>}

      <div className="panel">
        <h2>Pedidos</h2>
        {orders.length === 0 && <p className="status-line">Sin pedidos</p>}
        <ul className="order-list">
          {orders.map((o) => (
            <li key={o.id} className="trilay-row">
              <div>
                <div className="sku">{o.line.name}</div>
                <div className="name">
                  <span className="badge">{o.status}</span>{' '}
                  {new Date(o.createdAt).toLocaleString()}
                </div>
              </div>
              <button
                type="button"
                disabled={busy || o.status === OrderStatus.EXPORTADO_TRILAY}
                onClick={() => void onExport(o.id)}
              >
                {o.status === OrderStatus.EXPORTADO_TRILAY
                  ? 'Exportado'
                  : 'Exportar'}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {payload && (
        <div className="panel" style={{ marginTop: '1rem' }}>
          <h2>Resultado</h2>
          <p className="status-line">
            {payload.line} · {payload.status} · {payload.exportedAt}
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Control línea</th>
                <th>Factor</th>
                <th>Trilay</th>
                <th>Unidad</th>
              </tr>
            </thead>
            <tbody>
              {payload.items.map((item) => (
                <tr key={item.sku}>
                  <td>
                    <code>{item.sku}</code>
                    <div className="name">{item.name}</div>
                  </td>
                  <td>{item.lineControlQuantity}</td>
                  <td>{item.conversionFactor}</td>
                  <td>
                    <strong>{item.trilayQuantity}</strong>
                  </td>
                  <td>{item.trilayUnit ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
