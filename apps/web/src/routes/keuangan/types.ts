export interface CashLedgerEntry {
  id: string;
  branchId: string;
  branchName: string;
  time: string;
  type: "IN" | "OUT";
  category: string;
  account: "KAS_LACI" | "KAS_BRANKAS" | "BANK_BCA" | "BANK_TRANSFER" | string;
  refNumber: string;
  amount: number;
  balance: number;
  operator: string;
  description: string;
}

export interface CashierShiftRecord {
  id: string;
  shiftCode: string;
  branchId: string;
  branchName: string;
  cashierName: string;
  shiftLabel: string;
  startTime: string;
  endTime: string;
  initialCash: number;
  expectedCash: number;
  actualCash: number;
  cashDifference: number;
  totalNonCash: number;
  totalSales: number;
  pettyCashOut?: number;
  pettyCashIn?: number;
  cashRefunds?: number;
  isOpen: boolean;
  notes: string;
}

export interface ExpenseFormData {
  branchId: string;
  type: "IN" | "OUT";
  category: string;
  account: string;
  amount: number;
  operator: string;
  description: string;
}
