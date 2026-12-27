/**
 * MVP demo rehearsal — runs the happy path twice against a local API.
 * Usage: node scripts/demo-smoke.mjs [baseUrl]
 */
const BASE = process.argv[2] ?? 'http://localhost:3001/api';
const AUTH_USER = process.env.AUTH_USER ?? 'admin';
const AUTH_PASSWORD = process.env.AUTH_PASSWORD ?? 'admin1234';
let authToken = '';

async function api(path, { method = 'GET', role = 'ADMIN', body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      'x-user-role': role,
      'x-user-email': 'admin@wms.local',
    },
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  }
  return data;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function rehearsal(pass) {
  console.log(`\n=== Rehearsal pass ${pass} ===`);

  const search = await api('/inventory/search?query=TRI-FILM-120');
  assert(search.results?.length >= 2, 'Film should appear in ≥2 locations');
  for (const hit of search.results) {
    assert(
      String(hit.location.fullCode).startsWith('A1-'),
      `Unexpected code ${hit.location.fullCode}`,
    );
  }
  console.log('  ✓ search multi-location', search.results.length);

  const lines = await api('/lines');
  const line = lines.find((l) => l.name === 'Línea 120');
  assert(line, 'Line Línea 120 missing');

  const order = await api('/orders', {
    method: 'POST',
    role: 'ARMADOR',
    body: { lineId: line.id, multiplier: 1 },
  });
  assert(order.items?.length === 3, 'Order should have 3 BOM items');
  console.log('  ✓ order created', order.id.slice(-6));

  const filmItem = order.items.find((i) => i.supply.sku === 'TRI-FILM-120');
  assert(filmItem.availableLocations?.length >= 2, 'Film needs 2 available locs');
  const alt = filmItem.availableLocations.find(
    (l) => l.locationShelfId !== filmItem.pickLocationShelf?.id,
  );
  assert(alt, 'Alternate film shelf missing');

  const qtyPrimary = 60;
  const qtyAlt = 40;
  await api(`/orders/${order.id}/armado`, {
    method: 'PATCH',
    role: 'ARMADOR',
    body: {
      items: order.items.map((item) => {
        if (item.supply.sku === 'TRI-FILM-120') {
          return {
            orderItemId: item.id,
            allocations: [
              {
                locationShelfId: filmItem.allocations[0].locationShelfId,
                quantity: qtyPrimary,
              },
              { locationShelfId: alt.locationShelfId, quantity: qtyAlt },
            ],
            rolls: [{ rollIndex: 1, armadoVal: qtyPrimary + qtyAlt }],
          };
        }
        const q = Number(item.requestedQuantity);
        return {
          orderItemId: item.id,
          allocations: item.allocations?.length
            ? [{ locationShelfId: item.allocations[0].locationShelfId, quantity: q }]
            : undefined,
          deliveredQuantity: q,
        };
      }),
    },
  });
  console.log('  ✓ multi-rack armado');

  const maps = await api(`/orders/${order.id}/maps`, { role: 'ARMADOR' });
  assert(maps.floors?.length >= 1, 'Order maps should include floors');
  console.log('  ✓ order maps', maps.floors.length, 'floor(s)');

  await api(`/orders/${order.id}/status`, {
    method: 'PATCH',
    role: 'ARMADOR',
    body: { status: 'REVISION_DEPOSITO' },
  });

  const afterArmado = await api(`/orders/${order.id}`, { role: 'VALIDADOR' });
  await api(`/orders/${order.id}/depot-review`, {
    method: 'PATCH',
    role: 'VALIDADOR',
    body: {
      items: afterArmado.items.map((item) => {
        if (item.supply.isVariable) {
          return {
            orderItemId: item.id,
            rolls: item.rolls.map((r) => ({
              rollIndex: r.rollIndex,
              depotReviewVal: Number(r.armadoVal ?? r.requestedVal),
            })),
          };
        }
        return {
          orderItemId: item.id,
          depotReviewQuantity: Number(
            item.deliveredQuantity ?? item.requestedQuantity,
          ),
        };
      }),
    },
  });

  const invBefore = await api('/inventory/search?query=TRI-FILM-120');
  const beforeQty = invBefore.results.reduce((s, r) => s + Number(r.quantity), 0);

  await api(`/orders/${order.id}/status`, {
    method: 'PATCH',
    role: 'VALIDADOR',
    body: { status: 'CONTROL_LINEA' },
  });

  const invAfter = await api('/inventory/search?query=TRI-FILM-120');
  const afterQty = invAfter.results.reduce((s, r) => s + Number(r.quantity), 0);
  assert(
    afterQty < beforeQty,
    `Stock should drop (before=${beforeQty}, after=${afterQty})`,
  );
  console.log('  ✓ stock deducted', beforeQty, '→', afterQty);

  const forLine = await api(`/orders/${order.id}`, { role: 'VALIDADOR' });
  await api(`/orders/${order.id}/line-control`, {
    method: 'PATCH',
    role: 'VALIDADOR',
    body: {
      items: forLine.items.map((item) => {
        if (item.supply.isVariable) {
          return {
            orderItemId: item.id,
            qualityStatus: 'OK',
            rolls: item.rolls.map((r) => ({
              rollIndex: r.rollIndex,
              lineControlVal: Number(
                r.depotReviewVal ?? r.armadoVal ?? r.requestedVal,
              ),
            })),
          };
        }
        return {
          orderItemId: item.id,
          finalLineControlQuantity: Number(
            item.depotReviewQuantity ??
              item.deliveredQuantity ??
              item.requestedQuantity,
          ),
          qualityStatus: 'OK',
        };
      }),
    },
  });

  const trilay = await api(`/trilay-export/${order.id}`, {
    method: 'POST',
    role: 'EXPORTADOR',
  });
  assert(trilay.items?.length === 3, 'Trilay export items');
  console.log('  ✓ trilay export', trilay.status);

  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  const iso = `${y}-${m}-${d}`;
  const list = await api(`/orders?from=${iso}&to=${iso}&q=Línea`);
  assert(
    list.some((o) => o.id === order.id),
    'Order should appear in Hoy filter',
  );
  console.log('  ✓ orders filter Hoy');

  console.log(`Pass ${pass} OK`);
}

async function main() {
  console.log('API', BASE);
  const auth = await api('/auth/login', {
    method: 'POST',
    body: { username: AUTH_USER, password: AUTH_PASSWORD },
  });
  authToken = auth.token;
  await api('/lines'); // health
  await rehearsal(1);
  await rehearsal(2);
  console.log('\nBoth rehearsals passed.');
}

main().catch((err) => {
  console.error('\nSMOKE FAILED:', err.message);
  process.exit(1);
});
