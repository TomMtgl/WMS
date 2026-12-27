export enum UserRole {
  ARMADOR = 'ARMADOR',
  VALIDADOR = 'VALIDADOR',
  EXPORTADOR = 'EXPORTADOR',
  ADMIN = 'ADMIN',
}

export enum OrderStatus {
  CREADO = 'CREADO',
  EN_ARMADO = 'EN_ARMADO',
  REVISION_DEPOSITO = 'REVISION_DEPOSITO',
  CONTROL_LINEA = 'CONTROL_LINEA',
  EXPORTADO_TRILAY = 'EXPORTADO_TRILAY',
  CANCELADO = 'CANCELADO',
}

export enum QualityStatus {
  OK = 'OK',
  NO_OK = 'NO_OK',
}

export enum InventoryTxType {
  RECEIPT = 'RECEIPT',
  DISPATCH_LINEA = 'DISPATCH_LINEA',
  TRANSFER = 'TRANSFER',
  ADJUSTMENT = 'ADJUSTMENT',
}

export enum StorageUnitType {
  RACK = 'RACK',
  CANTILEVER = 'CANTILEVER',
  OTHER = 'OTHER',
}

export enum AisleOrientation {
  VERTICAL = 'VERTICAL',
  HORIZONTAL = 'HORIZONTAL',
}
