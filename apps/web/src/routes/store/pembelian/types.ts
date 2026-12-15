export interface InvoiceItemRow {
  id?: string;
  productId: string;
  productName: string;
  batchNo: string;
  expiredDate: string;
  unit: string;
  conversionFactor?: number;
  baseUnit?: string;
  qty: number;
  hna: number;
  growPrice?: number;
  growPercent?: number;
  updateCatalogHna?: boolean;
  updateCatalogHnaTouched?: boolean;
  salePriceUpdated?: boolean;
  disc1: number;
  disc2: number;
  subtotal?: number;
  poItemId?: string;
  qtyOrdered?: number;
  qtyRemaining?: number;
  estimatedHna?: number;
  discrepancyReason?: string;
  isRejected?: boolean;
  showDiscrepancyMenu?: boolean;
}

export interface DrawerBalanceInfo {
  branchId: string;
  isShiftOpen: boolean;
  shiftId: string | null;
  shiftName: string | null;
  cashierName: string | null;
  expectedCash: number;
  startTime: string | null;
}

export interface PurchaseInvoiceRecord {
  id: string;
  invoiceNumber: string;
  poNumber?: string;
  supplierId: string;
  supplierName: string;
  directVendorName?: string;
  branchId: string;
  branchName: string;
  invoiceDate: string;
  dueDate: string;
  isCredit?: boolean;
  paymentMethod?: string;
  paymentAccount?: "KAS_LACI" | "KAS_BRANKAS" | "BANK_TRANSFER" | string;
  totalAmount: number;
  paidAmount: number;
  status: string;
  itemsCount: number;
  taxPercent: number;
  notes: string;
  receivedBy?: string;
  receivedByName?: string;
  items?: InvoiceItemRow[];
  payments?: {
    paymentNumber: string;
    paymentDate: string;
    paymentMethod: string;
    amountPaid: number;
  }[];
}

export interface SpItemRow {
  id?: string;
  productId: string;
  productName: string;
  qty: number;
  qtyOrdered?: number;
  qtyReceived?: number;
  qtyRemaining?: number;
  unit: string;
  estimatedHna: number;
  subtotal?: number;
  notes?: string;
  selected?: boolean;
  isFromPreviousOrder?: boolean;
}

export interface PurchaseOrderRecord {
  id: string;
  orderNumber: string;
  orderType: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  branchName?: string;
  branchAddress?: string;
  branchPhone?: string;
  branchSiaNumber?: string;
  branchSignatureUrl?: string;
  branchStampUrl?: string;
  orderDate: string;
  status: string;
  pharmacistName: string;
  sipa: string;
  totalItems: number;
  estimatedAmount: number;
  createdBy?: string;
  createdByName?: string;
  items?: SpItemRow[];
}

export interface ConsignmentRecord {
  id: string;
  receiptId?: string;
  receiptNumber: string;
  purchaseOrderId?: string | null;
  poNumber?: string | null;
  branchId?: string;
  branchName?: string;
  supplierId?: string;
  supplierName: string;
  date: string;
  productId?: string;
  productName: string;
  baseUnit?: string;
  unitName?: string;
  conversionFactor?: number;
  batchNo?: string;
  expiredDate?: string;
  receivedUnitQty?: number;
  receivedQty: number;
  soldQty: number;
  settledQty?: number;
  unsettledSoldQty?: number;
  returnedQty?: number;
  lostQty?: number;
  remainingQty: number;
  unitPrice: number;
  sellingPrice: number;
  unsettledAmount: number;
  totalPaidAmount?: number;
  status: string;
}

export interface ConsignmentSettlementRecord {
  id: string;
  settlementNumber: string;
  settlementDate: string;
  branchId: string;
  branchName: string;
  supplierName: string;
  totalSoldAmount: number;
  discountAmount: number;
  totalPaidAmount: number;
  paymentMethod: string;
  notes: string;
  items: Array<{
    id: string;
    productName: string;
    baseUnit: string;
    batchNo: string;
    soldQty: number;
    returnedQty: number;
    lostQty: number;
    unitCost: number;
    subtotalPayable: number;
  }>;
}

export interface KsnItemRow {
  poItemId?: string;
  productId: string;
  productName: string;
  unitName: string;
  batchNo: string;
  expiredDate: string;
  receivedQty: number;
  unitPrice: number;
  sellingPrice: number;
}

