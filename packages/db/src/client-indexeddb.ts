import Dexie, { type Table } from "dexie";

export interface LocalProduct {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  imageUrl?: string | null;
  description?: string | null;
  composition?: string | null;
  activeSubstance?: string | null;
  dosageForm?: string | null;
  defaultDosage?: string | null;
  indications?: string | null;
  sideEffects?: string | null;
  rackLocation?: string | null;
  drugClass: string;
  productType?: string;
  baseUnit: string;
  defaultPurchaseUnit?: string | null;
  referenceBuyPriceBase?: number;
  isConsignment?: boolean;
  isActive: boolean;
  units: Array<{
    unitName: string;
    conversionFactor: number;
    buyPrice?: number;
    salePriceGeneral: number;
    salePriceResep: number;
    salePriceGrosir: number;
    salePriceDelivery: number;
    salePriceMember: number;
    isBaseUnit: boolean;
    isSellable?: boolean;
    isPurchaseUnit?: boolean;
  }>;
  updatedAt: string;
}

export interface LocalBranchStock {
  productId: string;
  locationId: string;
  totalQtyBase: number;
  unbatchedQtyBase: number;
  updatedAt: string;
}

export interface LocalBatchStock {
  id: string; // composite: `${locationId}_${productId}_${batchId}`
  productId: string;
  locationId: string;
  batchId: string;
  batchNo: string | null;
  expiredDate: string | null;
  qtyBase: number;
  buyPrice: number;
  updatedAt: string;
}

export interface LocalPendingSale {
  id: string; // UUIDv7
  invoiceNo: string;
  payload: any;
  createdAt: string;
  synced: 0 | 1; // 0 = Pending, 1 = Synced
  retryCount: number;
  lastError: string | null;
}

export interface LocalStaffAuth {
  userId: string;
  username: string;
  fullName: string;
  role: string;
  pinHash: string; // Hash PBKDF2 dari PIN kasir
  tokenPayload: {
    tenantId: string;
    branchId: string;
    exp: number;
  };
}

export interface LocalPendingShift {
  id: string;
  action: "OPEN" | "CLOSE";
  localShiftId: string;
  serverShiftId: string | null;
  branchId: string;
  userId: string;
  branchShiftId?: string;
  shiftNumber?: number;
  shiftName?: string;
  initialCash?: number;
  actualCash?: number;
  notes?: string;
  createdAt: string;
  synced: 0 | 1;
  retryCount: number;
  lastError: string | null;
}

export type ReadSnapshotDataset =
  | "sales"
  | "bundles"
  | "prescriptions"
  | "counselings"
  | "doctors";

export interface LocalReadSnapshot {
  key: string;
  tenantId: string;
  branchId: string;
  dataset: ReadSnapshotDataset;
  data: any[];
  syncedAt: string;
}

export class ApotekuDexieDB extends Dexie {
  products!: Table<LocalProduct, string>;
  branchStocks!: Table<LocalBranchStock, string>;
  batchStocks!: Table<LocalBatchStock, string>;
  pendingSales!: Table<LocalPendingSale, string>;
  pendingShifts!: Table<LocalPendingShift, string>;
  staffAuth!: Table<LocalStaffAuth, string>;
  readSnapshots!: Table<LocalReadSnapshot, string>;

  constructor() {
    super("ApotekuLocalDB");
    this.version(3).stores({
      products: "id, sku, barcode, name, activeSubstance, rackLocation, drugClass, isActive, updatedAt",
      branchStocks: "[locationId+productId], locationId, productId, totalQtyBase, updatedAt",
      batchStocks: "id, [locationId+productId], productId, locationId, batchId, batchNo, expiredDate, qtyBase, [locationId+productId+expiredDate]",
      pendingSales: "id, invoiceNo, createdAt, synced, retryCount",
      staffAuth: "userId, username",
    });
    this.version(4).stores({
      products: "id, sku, barcode, name, activeSubstance, rackLocation, drugClass, isActive, updatedAt",
      branchStocks: "[locationId+productId], locationId, productId, totalQtyBase, updatedAt",
      batchStocks: "id, [locationId+productId], productId, locationId, batchId, batchNo, expiredDate, qtyBase, [locationId+productId+expiredDate]",
      pendingSales: "id, invoiceNo, createdAt, synced, retryCount",
      pendingShifts: "id, action, localShiftId, branchId, createdAt, synced",
      staffAuth: "userId, username",
    });
    this.version(5).stores({
      products: "id, sku, barcode, name, activeSubstance, rackLocation, drugClass, isActive, updatedAt",
      branchStocks: "[locationId+productId], locationId, productId, totalQtyBase, updatedAt",
      batchStocks: "id, [locationId+productId], productId, locationId, batchId, batchNo, expiredDate, qtyBase, [locationId+productId+expiredDate]",
      pendingSales: "id, invoiceNo, createdAt, synced, retryCount",
      pendingShifts: "id, action, localShiftId, branchId, createdAt, synced",
      staffAuth: "userId, username",
      readSnapshots: "key, tenantId, branchId, dataset, syncedAt",
    });
  }
}

export const localDb = new ApotekuDexieDB();
