export interface ConsoleTrafficPoint {
  ts: number;
  label: string;
  rps: number;
  avgMs: number;
}

export interface ConsoleServiceItem {
  key: string;
  label: string;
  statusText: string;
  tone: "emerald" | "amber" | "rose";
}

export interface ConsoleMaintenanceState {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceScheduledAt: string | null;
}

export interface ConsoleSystemHealth {
  status: string;
  dbConnected: boolean;
  activeDbConnections: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPercent: number;
  cpuPercent: number;
  diskPercent: number;
  platform: string;
  traffic: {
    reqPerSec: number;
    avgResponseMs: number;
    uptimePercent: number;
    totalRequests: number;
    series: ConsoleTrafficPoint[];
  };
  services: ConsoleServiceItem[];
  maintenance: ConsoleMaintenanceState;
}

export interface ConsoleOverviewKpis {
  totalTenants: number;
  activeTenants: number;
  newThisWeek: number;
  mrr: number;
  paidRatioPercent: number;
  activeCashierSessions: number;
  syncQueuePending: number;
}

export interface ConsolePlan {
  id: string;
  code: string;
  name: string;
  billingCycle: string;
  pricingModel?: "FLAT" | "PER_BRANCH" | string;
  price: string | number;
  minBranches?: number;
  maxBranches: number;
  maxUsers?: number;
  userQuotaPerBranch?: number;
  trialDays: number;
}

export interface ConsoleTenantRow {
  id: string;
  code: string;
  name: string;
  subdomain: string | null;
  displaySubdomain: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  planCode: string | null;
  planName: string | null;
  billingCycle: string | null;
  pricingModel?: string | null;
  planPrice: string | number | null;
  subscriptionStatus: string;
  maxBranches: number | null;
  maxUsers?: number | null;
  userQuotaPerBranch?: number | null;
  discountType?: "NONE" | "PERCENT" | "FIXED" | string | null;
  discountValue?: number | string | null;
  voucherCode?: string | null;
  discountNotes?: string | null;
  effectivePricing?: {
    baseAmount: number;
    discountAmount: number;
    finalAmount: number;
    billableBranches: number;
    monthlyEquivalent: number;
  };
  userQuota?: {
    used: number;
    max: number;
    remaining: number;
    usagePercent: number;
    isAtLimit: boolean;
    isNearLimit: boolean;
    isUnlimited: boolean;
    perBranchLimit: number;
  };
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  branchCount: number;
  userCount: number;
  pendingInvoiceId: string | null;
  badge: {
    label: string;
    tone: "emerald" | "amber" | "rose" | "slate";
  };
  createdAt: string;
}

export interface ConsoleInvoice {
  id: string;
  tenantId: string;
  invoiceNo: string;
  baseAmount?: string | number;
  discountAmount?: string | number;
  prorationCredit?: string | number;
  voucherCode?: string | null;
  amount: string | number;
  status: string;
  paymentMethod: string;
  gatewayRef: string | null;
  notes?: string | null;
  paidAt: string | null;
  createdAt: string;
}

export const DISCOUNT_TYPE_OPTIONS = [
  { value: "NONE", label: "Tidak Ada" },
  { value: "PERCENT", label: "Persen (%)" },
  { value: "FIXED", label: "Potongan Rp" }
];

export const SUBSCRIPTION_STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktif" },
  { value: "TRIAL", label: "Trial" },
  { value: "VERIFICATION_PENDING", label: "Verifikasi QRIS" },
  { value: "PAST_DUE", label: "Menunggak" },
  { value: "SUSPENDED", label: "Disuspend" }
];
