export type SalesTabType = "SEMUA" | "VOID" | "HOLD" | "VOID_ITEMS";

export interface UnifiedHeldCart {
  id: string;
  refNo: string;
  heldAt: string;
  patientName: string;
  customerName: string;
  customerType: string;
  itemCount: number;
  total: number;
  source: "POS_LOCAL" | "SERVER_DB";
  items: any[];
  rawSale?: any;
}

export interface VoidedItemAuditRecord {
  id: string;
  transactionId: string;
  invoiceNo: string;
  createdAt: string;
  cashierName: string;
  branchName: string;
  customerName: string;
  productName: string;
  batchNo: string;
  unit: string;
  originalQty: number;
  price: number;
  lostSubtotal: number;
  voidReason: string;
  parentSale: any;
}

export interface SalesSummary {
  totalSalesToday: number;
  transactionsToday: number;
  totalPrescriptions: number;
  unpaidReceivables: number;
  totalSalesMonth: number;
  averageBasketSize: number;
  cashInDrawer: number;
}
