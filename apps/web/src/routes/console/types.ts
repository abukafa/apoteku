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
  price: string | number;
  maxBranches: number;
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
  planPrice: string | number | null;
  subscriptionStatus: string;
  maxBranches: number | null;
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
  amount: string | number;
  status: string;
  paymentMethod: string;
  gatewayRef: string | null;
  paidAt: string | null;
  createdAt: string;
}
