export interface CustomerRecord {
  id: string;
  code?: string;
  name: string;
  phone?: string;
  address?: string;
  customerType?: string;
  priceTier?: string;
  pointBalance?: number;
  loyaltyPoints?: number;
  isActive?: boolean;
}

export interface CustomerFormData {
  name: string;
  code: string;
  phone: string;
  address: string;
  customerType: "UMUM" | "MEMBER" | "RESEP" | "GROSIR";
  pointBalance: number;
  isActive: boolean;
}

export interface DebtCustomerRecord {
  id: string;
  transactionId?: string;
  customerName: string;
  code: string;
  phone: string;
  invoiceRef: string;
  totalDebt: number;
  dueDate: string;
  status: string;
}
