import { useState } from 'react';
import * as XLSX from 'xlsx';
import { importMaster, parseCsv, type ImportResult } from '../../shared/api';
import { useRole } from '../../shared/role-context';

type Kind = 'lines' | 'supplies' | 'bom';

export function ImportPage() {
  const { role } = useRole();
  const [kind, setKind] = useState<Kind>('supplies');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [sheetInfo, setSheetInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onFile(file: File | null) {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setSheetInfo(null);
    try {
      const isExcel = /\.(xlsx|xls)$/i.test(file.name);
      let rows: Record<string, string>[];
      if (isExcel) {
        const parsed = await parseExcelFile(file, kind);
        rows = parsed.rows;
        setSheetInfo(`Hoja leída: "${parsed.sheetName}" (${rows.length} filas)`);
      } else {
        const text = await file.text();
        rows = parseCsv(text).map(normalizeRow);
      }

      if (!rows.length) {
        throw new Error('Archivo vacío');
      }
      const res = await importMaster(role, kind, mapRows(kind, rows));
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de importación');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <header className="page-header">
        <h1>Importación</h1>
      </header>

      <div className="toolbar">
        <label>
          Tipo
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
          >
            <option value="supplies">02_INSUMOS (Excel / CSV)</option>
            <option value="lines">01_LINEAS</option>
            <option value="bom">03_BOM</option>
          </select>
        </label>
        <label className="file-btn">
          {loading ? 'Importando…' : 'Subir Excel o CSV'}
          <input
            type="file"
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            hidden
            disabled={loading}
            onChange={(e) => {
              void onFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {sheetInfo && <p className="status-line">{sheetInfo}</p>}
      {error && <p className="status-line error">{error}</p>}
      {result && (
        <div className="panel">
          <p>
            Procesadas: {result.processed} · Creadas: {result.created} ·
            Actualizadas: {result.updated}
          </p>
          {result.errors.length > 0 && (
            <ul className="error-list">
              {result.errors.slice(0, 50).map((err, i) => (
                <li key={`${err}-${i}`}>{err}</li>
              ))}
              {result.errors.length > 50 && (
                <li>… y {result.errors.length - 50} error(es) más</li>
              )}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

async function parseExcelFile(
  file: File,
  kind: Kind,
): Promise<{ sheetName: string; rows: Record<string, string>[] }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const preferredSheet =
    kind === 'supplies'
      ? wb.SheetNames.find((n) => n.trim().toLowerCase() === 'sku')
      : undefined;
  const sheetName = preferredSheet ?? wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('El Excel no tiene hojas');
  }
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  // Detect header row (handles title banners like row 1 "LISTADO GENERAL FLEXCOLOR")
  const headerMarkers = [
    'cod.trilay',
    'sku',
    'nombre',
    'linea',
    'line',
  ];
  let headerIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 6); i += 1) {
    const cells = (matrix[i] ?? []).map((c) =>
      String(c ?? '').trim().toLowerCase(),
    );
    if (cells.some((c) => headerMarkers.includes(c))) {
      headerIdx = i;
      break;
    }
  }

  const headers = (matrix[headerIdx] ?? []).map((c) =>
    String(c ?? '').trim().toLowerCase(),
  );
  const rows: Record<string, string>[] = [];

  for (let i = headerIdx + 1; i < matrix.length; i += 1) {
    const line = matrix[i] ?? [];
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let j = 0; j < headers.length; j += 1) {
      const key = headers[j];
      if (!key) continue;
      const val = String(line[j] ?? '').trim();
      if (val) hasValue = true;
      // Preserve first non-empty value if duplicate column header exists
      if (!(key in obj) || !obj[key]) {
        obj[key] = val;
      }
    }
    if (hasValue) rows.push(obj);
  }

  return { sheetName, rows };
}

function normalizeRow(row: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.trim().toLowerCase()] = v;
  }
  return out;
}

function mapRows(kind: Kind, rows: Record<string, string>[]) {
  if (kind === 'lines') {
    return rows.map((r) => ({
      nombre: r.nombre ?? r.name ?? '',
      activo: r.activo ?? r.active ?? 'true',
    }));
  }
  if (kind === 'bom') {
    return rows.map((r) => ({
      linea: r.linea ?? r.line ?? '',
      sku: r.sku ?? r['cod.trilay'] ?? '',
      cantidad_base: r.cantidad_base ?? r.cantidad ?? '',
    }));
  }
  return rows.map((r) => {
    const estado = (r.estado ?? '').trim();
    const activo = estado
      ? estado.toUpperCase() === 'VIGENTE'
        ? 'true'
        : 'false'
      : (r.activo ?? 'true');
    return {
      'cod.trilay': r['cod.trilay'] ?? r.sku ?? '',
      sku: r['cod.trilay'] ?? r.sku ?? '',
      'cod.prov.':
        r['cod.prov.'] ??
        r['codigo de proveedor'] ??
        r.codigo_proveedor ??
        '',
      nombre: r.nombre ?? r.name ?? '',
      um: r.um ?? r.unidad ?? r.unit ?? 'u',
      rubro: r.rubro ?? '',
      proveedor: r.proveedor ?? '',
      'cod trilay2': r['cod trilay2'] ?? '',
      'cod vtx full': r['cod vtx full'] ?? '',
      responsable: r.responsable ?? '',
      costo: r.costo ?? '',
      mon: r.mon ?? '',
      'cant x bulto': r['cant x bulto'] ?? '',
      um2: r.um2 ?? '',
      'master box': r['master box'] ?? '',
      'nombre vtx': r['nombre vtx'] ?? '',
      'pto 3': r['pto 3'] ?? '',
      condicion: r.condicion ?? '',
      clase: r.clase ?? '',
      linea: r.linea ?? '',
      tipo: r.tipo ?? '',
      estado,
      ncm: r.ncm ?? '',
      descripcion: r.descripcion ?? r.description ?? r.rubro ?? '',
      variable: r.variable ?? 'false',
      lote: r.lote ?? r.lot ?? '',
      unidad_trilay: r.unidad_trilay ?? '',
      factor_conversion_trilay: r.factor_conversion_trilay ?? '1',
      almacen: r.almacen ?? r.warehouse ?? '',
      nivel_piso:
        r.nivel_piso ?? r['nivel del galpon'] ?? r['nivel del galpón'] ?? '',
      pasillo: r.pasillo ?? r.aisle ?? '',
      rack: r.rack ?? '',
      nivel_rack: r.nivel_rack ?? r.shelf ?? '',
      activo,
      cantidad: r.cantidad ?? r.quantity ?? '0',
    };
  });
}
