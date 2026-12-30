export interface SupplierRecord {
  id: string;
  code: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  contactPerson?: string;
  paymentTermDays?: number;
  isConsignment?: boolean;
  isActive?: boolean;
}

export interface SupplierFormData {
  code: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  contactPerson: string;
  paymentTermDays: number;
  isConsignment: boolean;
  isActive: boolean;
}

export interface PbfDebtRecord {
  id: string;
  branchId?: string;
  supplierName: string;
  code: string;
  invoiceRef: string;
  totalDebt: number;
  grandTotal?: number;
  paidAmount?: number;
  dueDate: string;
  status: "OVERDUE" | "DUE_SOON" | "CURRENT" | "PAID";
  daysLeft: number;
}

export interface DebtPaymentRecord {
  id: string;
  paymentNumber: string;
  paymentDate: string;
  paymentMethod: string;
  amountPaid: number;
  invoiceNumber?: string;
  supplierName?: string;
  branchName?: string;
}
