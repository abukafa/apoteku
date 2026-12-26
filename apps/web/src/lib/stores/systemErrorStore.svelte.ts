import { browser } from "$app/environment";
import { env } from "$env/dynamic/public";
import {
  detectErrorZone,
  parseHostContext,
  type DynamicErrorInput,
  type HealthProbeSnapshot
} from "@apoteku/core";

const API_BASE_URL =
  (browser && (window as any).__API_BASE_URL__) ||
  env.PUBLIC_API_URL ||
  (browser ? "" : "http://localhost:3001");

const PERSISTENT_ERROR_CODES = new Set([
  "MAINTENANCE_MODE",
  "TENANT_SUSPENDED",
  "TENANT_INACTIVE",
  "TENANT_TRIAL_EXPIRED",
  "TENANT_PAYMENT_REQUIRED",
  "BLOCKED_SUBDOMAIN"
]);

function readCurrentUserMeta(): { role?: string; isSuperAdmin: boolean } {
  if (!browser) return { isSuperAdmin: false };
  try {
    const isSupportTab = Boolean(sessionStorage.getItem("apoteku_support_mode"));
    const rawUser = isSupportTab
      ? sessionStorage.getItem("apoteku_support_user")
      : localStorage.getItem("apoteku_session_user");
    if (!rawUser) return { isSuperAdmin: false };
    const parsed = JSON.parse(rawUser);
    const role = String(parsed?.role || "").toUpperCase();
    return { role, isSuperAdmin: role === "SUPERADMIN" };
  } catch {
    return { isSuperAdmin: false };
  }
}

class SystemErrorStore {
  activeError = $state<DynamicErrorInput | null>(null);
  healthProbe = $state<HealthProbeSnapshot | null>(null);
  isCheckingHealth = $state(false);

  constructor() {
    if (browser) {
      window.addEventListener("apoteku:maintenance-mode", (ev: Event) => {
        const detail = (
          ev as CustomEvent<{ message?: string; scheduledAt?: string | null; endpoint?: string }>
        ).detail;
        this.reportMaintenance({
          message: detail?.message,
          scheduledAt: detail?.scheduledAt ?? null,
          endpoint: detail?.endpoint
        });
      });

      window.addEventListener("apoteku:system-error", (ev: Event) => {
        const detail = (ev as CustomEvent<DynamicErrorInput>).detail;
        if (detail) {
          this.reportFatalError(detail);
        }
      });
    }
  }

  reportMaintenance(params: {
    message?: string;
    scheduledAt?: string | null;
    endpoint?: string;
  }) {
    if (!browser) return;
    const pathname = window.location.pathname || "/";
    const zone = detectErrorZone(pathname);
    const { role, isSuperAdmin } = readCurrentUserMeta();

    // Superadmin, rute /console, dan halaman /login tetap diizinkan agar admin dapat masuk & mematikan Maintenance Mode
    if (isSuperAdmin || zone === "console" || pathname === "/login" || pathname.startsWith("/login/")) {
      return;
    }

    const hostCtx = parseHostContext(window.location.host);
    this.activeError = {
      status: 503,
      code: "MAINTENANCE_MODE",
      message: params.message,
      scheduledAt: params.scheduledAt ?? null,
      path: pathname,
      endpoint: params.endpoint,
      zone,
      userRole: role,
      subdomain: hostCtx.subdomain,
      rootDomain: hostCtx.rootDomain,
      rootOrigin: hostCtx.rootOrigin,
      timestamp: new Date().toISOString()
    };
  }

  reportFatalError(input: DynamicErrorInput) {
    const pathname =
      input.path || (browser ? window.location.pathname || "/" : "/");
    const zone = input.zone || detectErrorZone(pathname);
    const { role } = readCurrentUserMeta();
    const hostCtx = browser ? parseHostContext(window.location.host) : null;

    this.activeError = {
      ...input,
      path: pathname,
      zone,
      userRole: input.userRole || role,
      subdomain: input.subdomain ?? hostCtx?.subdomain ?? null,
      rootDomain: input.rootDomain ?? hostCtx?.rootDomain ?? "apoteku.id",
      rootOrigin: input.rootOrigin ?? hostCtx?.rootOrigin ?? "https://apoteku.id",
      timestamp: input.timestamp || new Date().toISOString()
    };
  }

  clear(force = false) {
    if (!this.activeError) return;
    const code = String(this.activeError.code || "").toUpperCase();
    if (!force && PERSISTENT_ERROR_CODES.has(code)) {
      return;
    }
    this.activeError = null;
  }

  async probeBackendHealth(autoClearIfRecovered = false): Promise<HealthProbeSnapshot> {
    this.isCheckingHealth = true;
    const startedAt = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${API_BASE_URL}/health`, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal
      });
      clearTimeout(timer);

      const latencyMs = Date.now() - startedAt;
      if (!res.ok) {
        const snapshot: HealthProbeSnapshot = {
          checkedAt: new Date().toISOString(),
          reachable: false,
          status: "unreachable",
          db: "unknown",
          latencyMs
        };
        this.healthProbe = snapshot;
        return snapshot;
      }

      const data = await res.json().catch(() => null);
      const dbStatus: HealthProbeSnapshot["db"] =
        data?.db === "connected"
          ? "connected"
          : data?.db === "disconnected"
            ? "disconnected"
            : "unknown";
      const maintActive = Boolean(data?.maintenance?.active);
      const overallStatus: HealthProbeSnapshot["status"] =
        dbStatus === "disconnected"
          ? "degraded"
          : maintActive
            ? "maintenance"
            : "ok";

      const snapshot: HealthProbeSnapshot = {
        checkedAt: new Date().toISOString(),
        reachable: true,
        status: overallStatus,
        db: dbStatus,
        maintenance: data?.maintenance
          ? {
              active: maintActive,
              message: data.maintenance.message,
              scheduledAt: data.maintenance.scheduledAt ?? null
            }
          : undefined,
        latencyMs
      };

      this.healthProbe = snapshot;

      // Upgrade atau pulihkan activeError berdasarkan kondisi real dari /health
      if (this.activeError) {
        const activeCode = String(this.activeError.code || "").toUpperCase();
        if (dbStatus === "disconnected") {
          this.activeError = {
            ...this.activeError,
            status: 503,
            code: "DB_DISCONNECTED",
            healthProbe: snapshot
          };
        } else if (maintActive && activeCode !== "MAINTENANCE_MODE") {
          this.reportMaintenance({
            message: snapshot.maintenance?.message,
            scheduledAt: snapshot.maintenance?.scheduledAt,
            endpoint: this.activeError.endpoint || "/health"
          });
        } else if (autoClearIfRecovered && overallStatus === "ok") {
          if (
            activeCode === "MAINTENANCE_MODE" ||
            activeCode === "DB_DISCONNECTED" ||
            activeCode === "BAD_GATEWAY" ||
            activeCode === "GATEWAY_TIMEOUT" ||
            activeCode === "SERVICE_UNAVAILABLE" ||
            Number(this.activeError.status || 0) >= 500
          ) {
            this.activeError = null;
          }
        } else {
          this.activeError = {
            ...this.activeError,
            healthProbe: snapshot
          };
        }
      }

      return snapshot;
    } catch {
      const snapshot: HealthProbeSnapshot = {
        checkedAt: new Date().toISOString(),
        reachable: false,
        status: "unreachable",
        db: "unknown",
        latencyMs: Date.now() - startedAt
      };
      this.healthProbe = snapshot;
      return snapshot;
    } finally {
      this.isCheckingHealth = false;
    }
  }
}

export const systemErrorStore = new SystemErrorStore();
