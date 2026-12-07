export interface LedgerEntry {
  id: string;
  branchId?: string;
  branchName?: string;
  productId: string;
  productName: string;
  sku?: string;
  date: string;
  rawDate?: string;
  refNumber: string;
  type: string;
  rawMutationType?: string;
  batch: string;
  expiryDate?: string;
  qtyIn: number;
  qtyOut: number;
  balance: number;
  unit: string;
  notes: string;
  operator: string;
}

export interface OpnameAdjustmentRecord {
  id: string;
  docNumber: string;
  date: string;
  branchId: string;
  productId: string;
  productName: string;
  sku: string;
  batchId: string;
  batchNumber: string;
  expiredDate?: string;
  unit: string;
  systemQty: number;
  actualQty: number;
  differenceQty: number; // actualQty - systemQty
  costPerUnit: number;
  valueDifference: number; // differenceQty * costPerUnit
  reasonType: "STOCK_OPNAME" | "DAMAGED" | "EXPIRED" | "DISCREPANCY";
  notes: string;
  operator: string;
}

export interface FormProductUnit {
  unitName: string;
  conversionFactor: number;
  buyPrice: number;
  salePriceGeneral: number;
  salePriceResep: number;
  salePriceMember: number;
  salePriceGrosir: number;
  marginGeneral?: number;
  marginResep?: number;
  marginMember?: number;
  marginGrosir?: number;
  isBaseUnit: boolean;
  isSellable: boolean;
  isPurchaseUnit: boolean;
}

export interface BundleItem {
  componentProductId: string;
  name: string;
  sku: string;
  baseUnit: string;
  regularPrice: number;
  buyPrice: number;
  quantity: number;
}

export interface BundleRecord {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  salePrice: number;
  rackLocation?: string;
  indications?: string;
  items: BundleItem[];
}

export interface CategoryRecord {
  id: string;
  name: string;
}

export interface OpnameDiscrepancySummary {
  totalChecked: number;
  discrepancyCount: number;
  lossCount: number;
  gainCount: number;
  matchCount: number;
  totalLossValue: number;
  totalGainValue: number;
  netValueDiff: number;
}
