import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import { buildTenantSubdomainUrl, parseHostContext } from "@apoteku/core";
import type {
  ConsoleInvoice,
  ConsoleOverviewKpis,
  ConsolePlan,
  ConsoleSystemHealth,
  ConsoleTenantRow
} from "./types";

export class ConsoleController {
  isLoading = $state(true);
  isRefreshing = $state(false);
  activeNav = $state<string>("overview");

  scope = $state<"PLATFORM" | "TENANT">("TENANT");
  kpis = $state<ConsoleOverviewKpis>({
    totalTenants: 0,
    activeTenants: 0,
    newThisWeek: 0,
    mrr: 0,
    paidRatioPercent: 0,
    activeCashierSessions: 0,
    syncQueuePending: 0
  });

  systemHealth = $state<ConsoleSystemHealth>({
    status: "Normal (Bun + Elysia)",
    dbConnected: true,
    activeDbConnections: 1,
    ramUsedGb: 0,
    ramTotalGb: 8,
    ramPercent: 0,
    cpuPercent: 0,
    diskPercent: 38,
    platform: "linux",
    traffic: {
      reqPerSec: 0,
      avgResponseMs: 12,
      uptimePercent: 99.98,
      totalRequests: 0,
      series: []
    },
    services: [],
    maintenance: {
      maintenanceMode: false,
      maintenanceMessage: "",
      maintenanceScheduledAt: null
    }
  });

  tenants = $state<ConsoleTenantRow[]>([]);
  plans = $state<ConsolePlan[]>([]);
  totalTenantsCount = $state(0);
  page = $state(1);
  limit = $state(10);
  totalPages = $state(1);

  searchQuery = $state("");
  globalSearchQuery = $state("");
  selectedPlan = $state("ALL");
  selectedStatus = $state("ALL");

  // Modals
  showAddTenantModal = $state(false);
  manageTenantTarget = $state<ConsoleTenantRow | null>(null);
  billingTenantTarget = $state<ConsoleTenantRow | null>(null);
  tenantInvoices = $state<ConsoleInvoice[]>([]);
  isLoadingInvoices = $state(false);
  showMaintenanceModal = $state(false);

  // Quick action feedback
  quickActionBusy = $state<string | null>(null);
  impersonatingTenantId = $state<string | null>(null);

  isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  async init() {
    this.isLoading = true;
    await Promise.all([this.loadOverview(), this.loadTenants()]);
    this.isLoading = false;
    this.startPolling();
  }

  destroy() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  startPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      void this.loadOverview(true);
    }, 10000);
  }

  async loadOverview(silent = false) {
    if (!silent) this.isRefreshing = true;
    try {
      const res = await api.console.getOverview();
      if (res?.success && res.data) {
        this.scope = res.data.scope || "TENANT";
        this.kpis = res.data.kpis;
        if (res.data.systemHealth) {
          this.systemHealth = res.data.systemHealth;
        }
      }
    } catch {
      // ignore silent polling errors
    } finally {
      if (!silent) this.isRefreshing = false;
    }
  }

  async loadTenants() {
    try {
      const effectiveSearch = (this.searchQuery || this.globalSearchQuery).trim();
      const res = await api.console.listTenants({
        search: effectiveSearch || undefined,
        planCode: this.selectedPlan,
        status: this.selectedStatus,
        page: this.page,
        limit: this.limit
      });
      if (res?.success && res.data) {
        this.tenants = res.data.items || [];
        this.totalTenantsCount = res.data.total || 0;
        this.totalPages = res.data.totalPages || 1;
        this.plans = res.data.plans || [];
      }
    } catch (err: any) {
      alertStore.danger("Gagal memuat daftar tenant", err?.message || "Terjadi kesalahan");
    }
  }

  async enterStore(tenant: ConsoleTenantRow) {
    // Jika OWNER membuka tokonya sendiri, langsung masuk ke /store
    if (!this.isSuperAdmin) {
      window.location.href = "/store";
      return;
    }

    this.impersonatingTenantId = tenant.id;
    try {
      const res = await api.console.impersonateTenant(tenant.id);
      if (res?.success && res.data?.handoffCode) {
        const hostCtx = parseHostContext(window.location.host);
        const sub = res.data.targetSubdomain;
        const targetPath = `/store?handoff=${encodeURIComponent(res.data.handoffCode)}&support_mode=1`;
        const targetUrl =
          hostCtx.rootDomain === "localhost"
            ? `${window.location.origin}${targetPath}`
            : buildTenantSubdomainUrl(sub, targetPath, window.location.href);
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      } else {
        alertStore.danger("Gagal masuk Support Mode", res?.error || "Tidak dapat membuat sesi handoff");
      }
    } catch (err: any) {
      alertStore.danger("Gagal masuk Support Mode", err?.message || "Terjadi kesalahan");
    } finally {
      this.impersonatingTenantId = null;
    }
  }

  async openBillingModal(tenant: ConsoleTenantRow) {
    this.billingTenantTarget = tenant;
    this.isLoadingInvoices = true;
    this.tenantInvoices = [];
    try {
      const res = await api.console.listTenantInvoices(tenant.id);
      if (res?.success && res.data) {
        this.tenantInvoices = res.data;
      }
    } catch {
      this.tenantInvoices = [];
    } finally {
      this.isLoadingInvoices = false;
    }
  }

  async verifyInvoice(invoiceId: string) {
    try {
      const res = await api.console.verifyInvoice(invoiceId);
      if (res?.success) {
        alertStore.success("Pembayaran Diverifikasi", "Status langganan tenant telah diaktifkan.");
        if (this.billingTenantTarget) {
          await this.openBillingModal(this.billingTenantTarget);
        }
        await Promise.all([this.loadOverview(true), this.loadTenants()]);
      } else {
        alertStore.danger("Gagal verifikasi", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal verifikasi", err?.message || "Terjadi kesalahan");
    }
  }

  async toggleMaintenanceQuick() {
    if (!this.isSuperAdmin) return;
    const nextState = !this.systemHealth.maintenance.maintenanceMode;
    try {
      const res = await api.console.setMaintenanceMode({
        maintenanceMode: nextState,
        maintenanceMessage: this.systemHealth.maintenance.maintenanceMessage,
        maintenanceScheduledAt: this.systemHealth.maintenance.maintenanceScheduledAt
      });
      if (res?.success && res.data) {
        this.systemHealth.maintenance = res.data;
        alertStore.success(
          nextState ? "Mode Maintenance Aktif" : "Mode Maintenance Dimatikan",
          nextState
            ? "Akses operasional /store sementara dialihkan ke mode pemeliharaan."
            : "Seluruh layanan tenant kembali normal."
        );
      }
    } catch (err: any) {
      alertStore.danger("Gagal mengubah Mode Maintenance", err?.message || "Terjadi kesalahan");
    }
  }

  async runQuickAction(action: "docker-check" | "backup-db" | "clear-cache") {
    if (!this.isSuperAdmin) return;
    this.quickActionBusy = action;
    try {
      const res = await api.console.runSystemAction(action);
      if (res?.success && res.data) {
        const details = Array.isArray(res.data.details) ? res.data.details.join(" • ") : "";
        alertStore.success(res.data.summary, details);
      } else {
        alertStore.danger("Aksi gagal", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Aksi gagal", err?.message || "Terjadi kesalahan");
    } finally {
      this.quickActionBusy = null;
    }
  }

  exportAuditLogsCsv() {
    const rows = [
      ["Tenant", "Subdomain", "Paket", "Cabang", "Status"],
      ...this.tenants.map((t) => [
        t.name,
        t.displaySubdomain,
        t.planName || "-",
        String(t.branchCount || 1),
        t.badge.label
      ])
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `apoteku-console-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    alertStore.success("Export Selesai", "Data ringkasan tenant berhasil diunduh (CSV).");
  }
}
