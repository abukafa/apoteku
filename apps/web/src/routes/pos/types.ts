export type {
  Product,
  Branch,
  Category,
  Customer,
  Doctor,
  CashierShift,
  CartItem,
  PriceTier,
  CheckoutResult
} from "$lib/services/mock-api";

export type { DenominationCounts } from "@apoteku/core";
export type { ThermalReceiptData } from "$lib/components/ui/ThermalReceiptSheet.svelte";

export interface HeldCart {
  id: string;
  heldAt: string;
  refNo: string;
  patientName: string;
  customerName: string;
  cart: any[];
  total: number;
  customerType: any;
}

export interface ClinicService {
  id: string;
  code: string;
  name: string;
  category: string;
  tariff: number;
  description: string;
  fee?: number;
  serviceName?: string;
  isActive?: boolean;
}

export interface Courier {
  id: string;
  name: string;
  code?: string;
  defaultFee?: number;
  defaultCost?: number;
}

export interface BranchShiftOption {
  id: string;
  branchId: string;
  name: string;
  startTime: string;
  endTime: string;
  sortOrder: number;
  isActive: boolean;
}

export type PaymentMethod = "CASH" | "QRIS" | "DEBIT" | "EDC_DEBIT" | "EDC_CREDIT" | "TRANSFER" | "TEMPO";
