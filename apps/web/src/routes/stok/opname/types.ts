export interface UnitOption {
  id: string;
  unitName: string;
  conversionFactor: number;
  isBaseUnit: boolean;
}

export interface BatchOption {
  id: string;
  batchNo: string;
  expiredDate: string;
  currentStock: number;
  buyPrice: number;
}

export interface ScannedProduct {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  activeSubstance: string;
  dosageForm: string;
  rackLocation: string;
  drugClass: string;
  baseUnit: string;
  referenceBuyPriceBase: number;
  units: UnitOption[];
  batches: BatchOption[];
}

export interface TallyItem {
  tempId: string;
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  baseUnit: string;
  selectedUnitName: string;
  conversionFactor: number;
  batchId: string | null;
  batchNo: string;
  expiredDate: string;
  inputQty: number;
  baseQty: number;
  systemStockSnapshot: number;
  costPerUnit: number;
  notes: string;
  timestamp: string;
}
