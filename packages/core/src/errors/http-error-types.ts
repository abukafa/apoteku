/**
 * Tipe, Classifier, & Diagnostic Formatter untuk Sistem Error Dinamis Apoteku
 */

export type ErrorZone = "store" | "console" | "public";

export type ErrorTone = "amber" | "rose" | "blue" | "indigo" | "slate";

export type NormalizedErrorKind =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "ACCOUNT_INACTIVE"
  | "FORBIDDEN"
  | "BLOCKED_SUBDOMAIN"
  | "TENANT_SUSPENDED"
  | "TENANT_INACTIVE"
  | "TENANT_MISMATCH"
  | "NOT_FOUND"
  | "REQUEST_TIMEOUT"
  | "TOO_MANY_REQUESTS"
  | "CLIENT_ERROR_GENERIC"
  | "INTERNAL_SERVER_ERROR"
  | "BAD_GATEWAY"
  | "MAINTENANCE_MODE"
  | "DB_DISCONNECTED"
  | "SERVICE_UNAVAILABLE"
  | "GATEWAY_TIMEOUT"
  | "SERVER_ERROR_GENERIC"
  | "OFFLINE";

export interface HealthProbeSnapshot {
  checkedAt: string;
  reachable: boolean;
  status: "ok" | "maintenance" | "degraded" | "unreachable";
  db: "connected" | "disconnected" | "unknown";
  maintenance?: {
    active: boolean;
    message?: string;
    scheduledAt?: string | null;
  };
  latencyMs?: number;
}

export interface DynamicErrorInput {
  status?: number | null;
  code?: string | null;
  message?: string | null;
  path?: string | null;
  endpoint?: string | null;
  errorId?: string | null;
  timestamp?: string | null;
  requiredPermission?: string | null;
  userRole?: string | null;
  scheduledAt?: string | null;
  subdomain?: string | null;
  rootDomain?: string | null;
  rootOrigin?: string | null;
  zone?: ErrorZone;
  healthProbe?: HealthProbeSnapshot | null;
  browserOnline?: boolean;
  redirectTo?: string | null;
}

export interface ResolvedDynamicError {
  kind: NormalizedErrorKind;
  zone: ErrorZone;
  statusCode: number;
  statusLabel: string;
  badge: string;
  title: string;
  description: string;
  causes: string[];
  tips: string[];
  tone: ErrorTone;
  retryable: boolean;
  showHealthStatus: boolean;
  showMaintenanceSchedule: boolean;
  scheduledAtFormatted: string | null;
  technicalSummary: {
    statusCode: number;
    code: string;
    path: string;
    endpoint: string;
    errorId: string;
    timestamp: string;
    userRole: string;
    requiredPermission: string;
    subdomain: string;
    rawMessage: string;
  };
}

export function detectErrorZone(pathname?: string | null): ErrorZone {
  const raw = String(pathname || "").trim().toLowerCase();
  if (raw === "/console" || raw.startsWith("/console/")) return "console";
  if (raw === "/store" || raw.startsWith("/store/")) return "store";
  return "public";
}

export function formatMaintenanceSchedule(scheduledAt?: string | null): string | null {
  if (!scheduledAt) return null;
  const parsed = new Date(scheduledAt);
  if (Number.isNaN(parsed.getTime())) return String(scheduledAt);
  try {
    return parsed.toLocaleString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return parsed.toISOString();
  }
}

export function isUsefulRealMessage(msg?: string | null): boolean {
  const clean = String(msg || "").trim();
  if (!clean) return false;
  const genericPatterns = [
    /^not found$/i,
    /^internal error$/i,
    /^internal server error$/i,
    /^unknown error$/i,
    /^bad gateway$/i,
    /^service unavailable$/i,
    /^gateway timeout$/i,
    /^forbidden$/i,
    /^unauthorized$/i,
    /^error:?\s*\d{3}$/i
  ];
  return !genericPatterns.some((re) => re.test(clean));
}

export function classifyErrorCode(input: DynamicErrorInput): NormalizedErrorKind {
  const rawCode = String(input.code || "").trim().toUpperCase();
  const status = Number(input.status || 0);
  const probe = input.healthProbe;

  if (rawCode === "MAINTENANCE_MODE" || probe?.maintenance?.active) return "MAINTENANCE_MODE";
  if (rawCode === "BLOCKED_SUBDOMAIN") return "BLOCKED_SUBDOMAIN";
  if (
    rawCode === "TENANT_SUSPENDED" ||
    rawCode === "TENANT_TRIAL_EXPIRED" ||
    rawCode === "TENANT_PAYMENT_REQUIRED"
  ) {
    return "TENANT_SUSPENDED";
  }
  if (rawCode === "TENANT_INACTIVE") return "TENANT_INACTIVE";
  if (
    rawCode === "TENANT_MISMATCH" ||
    rawCode === "TENANT_SPOOF_BLOCKED" ||
    rawCode === "TENANT_UNBOUND"
  ) {
    return "TENANT_MISMATCH";
  }
  if (rawCode === "ACCOUNT_INACTIVE") return "ACCOUNT_INACTIVE";
  if (rawCode === "DB_DISCONNECTED" || (probe?.reachable && probe.db === "disconnected")) {
    return "DB_DISCONNECTED";
  }
  if (rawCode === "OFFLINE" || input.browserOnline === false) return "OFFLINE";
  if (rawCode === "FORBIDDEN" || status === 403) return "FORBIDDEN";
  if (rawCode === "UNAUTHORIZED" || status === 401) return "UNAUTHORIZED";
  if (rawCode === "NOT_FOUND" || status === 404) return "NOT_FOUND";
  if (rawCode === "VALIDATION" || rawCode === "BAD_REQUEST" || status === 400 || status === 422) {
    return "BAD_REQUEST";
  }
  if (rawCode === "REQUEST_TIMEOUT" || status === 408) return "REQUEST_TIMEOUT";
  if (rawCode === "TOO_MANY_REQUESTS" || status === 429) return "TOO_MANY_REQUESTS";
  if (rawCode === "BAD_GATEWAY" || status === 502) return "BAD_GATEWAY";
  if (rawCode === "GATEWAY_TIMEOUT" || status === 504) return "GATEWAY_TIMEOUT";
  if (rawCode === "SERVICE_UNAVAILABLE" || status === 503) return "SERVICE_UNAVAILABLE";
  if (rawCode === "INTERNAL_SERVER_ERROR" || status === 500) return "INTERNAL_SERVER_ERROR";

  if (status >= 400 && status < 500) return "CLIENT_ERROR_GENERIC";
  if (status >= 500) return "SERVER_ERROR_GENERIC";

  if (probe && !probe.reachable) return "BAD_GATEWAY";
  return "INTERNAL_SERVER_ERROR";
}

export function buildDiagnosticReportText(
  resolved: ResolvedDynamicError,
  healthProbe?: HealthProbeSnapshot | null
): string {
  const s = resolved.technicalSummary;
  const lines = [
    "=== LAPORAN DIAGNOSTIK ERROR APOTEKU ===",
    `Error ID     : ${s.errorId}`,
    `Waktu        : ${s.timestamp}`,
    `Zona         : ${resolved.zone.toUpperCase()}`,
    `Status / Kode: ${resolved.statusLabel} (${s.code})`,
    `Judul        : ${resolved.title}`,
    `Pesan        : ${resolved.description}`,
    `Halaman URL  : ${s.path}`,
    `API Endpoint : ${s.endpoint}`,
    `Peran User   : ${s.userRole}`,
    `Izin Diminta : ${s.requiredPermission}`,
    `Subdomain    : ${s.subdomain}`
  ];

  if (healthProbe) {
    lines.push(
      `Health API   : ${healthProbe.reachable ? healthProbe.status : "unreachable"}`,
      `Health DB    : ${healthProbe.db}`,
      `Maintenance  : ${healthProbe.maintenance?.active ? "ON" : "OFF"}`
    );
  }

  if (s.rawMessage && s.rawMessage !== "-" && s.rawMessage !== resolved.description) {
    lines.push(`Detail Mentah: ${s.rawMessage}`);
  }

  return lines.join("\n");
}
