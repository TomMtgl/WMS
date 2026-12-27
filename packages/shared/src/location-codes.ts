import { StorageUnitType } from './enums';

/** Letter(s) first, optional trailing digits: A1, P1, EP, R8, C1, N2 */
export const LOCATION_CODE_RE = /^[A-Z]+\d*$/;

export type LocationCodeKind =
  | 'warehouse'
  | 'zone'
  | 'aisle'
  | 'unit'
  | 'shelf';

const KIND_LABEL: Record<LocationCodeKind, string> = {
  warehouse: 'Almacén',
  zone: 'Piso',
  aisle: 'Pasillo',
  unit: 'Rack',
  shelf: 'Nivel',
};

const KIND_EXAMPLE: Record<LocationCodeKind, string> = {
  warehouse: 'A1',
  zone: 'P1 o EP',
  aisle: 'P1',
  unit: 'R1 o C1',
  shelf: 'N1',
};

export function normalizeLocationCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isValidLocationCode(code: string): boolean {
  return LOCATION_CODE_RE.test(normalizeLocationCode(code));
}

export function locationCodeError(
  kind: LocationCodeKind,
  code: string,
): string | null {
  const c = normalizeLocationCode(code);
  if (!c) return `${KIND_LABEL[kind]}: código obligatorio`;
  if (!LOCATION_CODE_RE.test(c)) {
    return `${KIND_LABEL[kind]}: letra(s) y opcional número (ej. ${KIND_EXAMPLE[kind]})`;
  }
  return null;
}

export function isValidUnitCode(
  code: string,
  unitType: StorageUnitType | string,
): boolean {
  const c = normalizeLocationCode(code);
  const type = String(unitType);
  if (type === 'RACK') return /^R\d+$/.test(c);
  if (type === 'CANTILEVER') return /^C\d+$/.test(c);
  return LOCATION_CODE_RE.test(c);
}

export function unitCodeError(
  code: string,
  unitType: StorageUnitType | string,
): string | null {
  const c = normalizeLocationCode(code);
  const type = String(unitType);
  if (!c) return 'Rack: código obligatorio';
  if (type === 'RACK') {
    if (!/^R\d+$/.test(c)) return 'Rack: código R + número (ej. R1, R08)';
    return null;
  }
  if (type === 'CANTILEVER') {
    if (!/^C\d+$/.test(c)) return 'Cantilever: código C + número (ej. C1)';
    return null;
  }
  if (!LOCATION_CODE_RE.test(c)) {
    return 'Unidad: letra(s) y opcional número (ej. X1)';
  }
  return null;
}

export const LOCATION_CODE_PLACEHOLDERS = {
  warehouse: 'A1',
  zone: 'P1',
  aisle: 'P1',
  unitRack: 'R1',
  unitCantilever: 'C1',
  unitOther: 'X1',
  shelf: 'N1',
} as const;
