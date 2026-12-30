export interface TrafficLogEntry {
  id: string;
  ts: number;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  tenantSubdomain: string | null;
  userRole: string | null;
  ipAddress?: string | null;
  deviceId?: string | null;
  userAgent?: string | null;
}

export interface TrafficLogSummary {
  total: number;
  error4xxCount: number;
  error5xxCount: number;
  errorRatePercent: number;
  p95Ms: number;
}

export type AnomalySeverity = "CRITICAL" | "HIGH" | "MEDIUM";

export type AnomalyRuleCode =
  | "AUTH_BRUTE_FORCE"
  | "TRAFFIC_SPIKE_IP"
  | "SERVER_ERROR_BURST"
  | "SCANNER_404_PROBING"
  | "CROSS_TENANT_SPRAY";

export interface TrafficAnomalyAlert {
  id: string;
  ruleCode: AnomalyRuleCode;
  severity: AnomalySeverity;
  title: string;
  description: string;
  ipAddress: string | null;
  deviceId: string | null;
  count: number;
  lastSeenAt: number;
}

export interface TrafficAnomalySeriesPoint {
  label: string;
  totalCount: number;
  errorCount: number;
  anomalyScore: number;
}

export function computePercentile(values: number[], percentile: number): number {
  const clean = values
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (clean.length === 0) return 0;

  const p = Math.max(0, Math.min(100, percentile));
  const idx = Math.min(clean.length - 1, Math.max(0, Math.ceil((p / 100) * clean.length) - 1));
  return Math.round(clean[idx]);
}

function parseLocalDayBoundaryMs(dateStr: string, endOfDay: boolean): number | null {
  const trimmed = String(dateStr || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const d = new Date(`${trimmed}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function filterTrafficLogs(
  logs: TrafficLogEntry[],
  opts?: {
    statusGroup?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    ip?: string;
    deviceId?: string;
  }
): TrafficLogEntry[] {
  const group = String(opts?.statusGroup || "ALL").trim().toUpperCase();
  const q = String(opts?.search || "").trim().toLowerCase();
  const ipFilter = String(opts?.ip || "").trim().toLowerCase();
  const deviceFilter = String(opts?.deviceId || "").trim().toLowerCase();
  const fromMs = opts?.dateFrom ? parseLocalDayBoundaryMs(opts.dateFrom, false) : null;
  const toMs = opts?.dateTo ? parseLocalDayBoundaryMs(opts.dateTo, true) : null;

  return logs.filter((entry) => {
    if (group === "2XX" && (entry.status < 200 || entry.status >= 300)) return false;
    if (group === "4XX" && (entry.status < 400 || entry.status >= 500)) return false;
    if (group === "5XX" && entry.status < 500) return false;

    if (fromMs !== null && entry.ts < fromMs) return false;
    if (toMs !== null && entry.ts > toMs) return false;

    if (ipFilter && !String(entry.ipAddress || "").toLowerCase().includes(ipFilter)) return false;
    if (deviceFilter && !String(entry.deviceId || "").toLowerCase().includes(deviceFilter)) return false;

    if (q) {
      const hay = [
        entry.method,
        entry.path,
        entry.tenantSubdomain || "",
        entry.userRole || "",
        entry.ipAddress || "",
        entry.deviceId || "",
        entry.userAgent || "",
        entry.status
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeTrafficSummary(logs: TrafficLogEntry[]): TrafficLogSummary {
  const total = logs.length;
  if (total === 0) {
    return {
      total: 0,
      error4xxCount: 0,
      error5xxCount: 0,
      errorRatePercent: 0,
      p95Ms: 0
    };
  }

  let error4xxCount = 0;
  let error5xxCount = 0;
  const durations: number[] = [];

  for (const log of logs) {
    if (log.status >= 400 && log.status < 500) error4xxCount += 1;
    if (log.status >= 500) error5xxCount += 1;
    durations.push(log.durationMs);
  }

  const errorTotal = error4xxCount + error5xxCount;
  return {
    total,
    error4xxCount,
    error5xxCount,
    errorRatePercent: Number(((errorTotal / total) * 100).toFixed(2)),
    p95Ms: computePercentile(durations, 95)
  };
}

const SEVERITY_WEIGHT: Record<AnomalySeverity, number> = {
  CRITICAL: 3,
  HIGH: 2,
  MEDIUM: 1
};

export function detectTrafficAnomalies(
  logs: TrafficLogEntry[],
  nowMs = Date.now()
): TrafficAnomalyAlert[] {
  const fiveMinAgo = nowMs - 5 * 60_000;
  const oneMinAgo = nowMs - 60_000;

  const recent5m = logs.filter((l) => l.ts >= fiveMinAgo && l.ts <= nowMs + 5000);
  const recent1m = recent5m.filter((l) => l.ts >= oneMinAgo);
  const alerts: TrafficAnomalyAlert[] = [];

  // 1. AUTH_BRUTE_FORCE (>= 5x 401/403 ke /auth/* dalam 5 menit dari 1 IP atau Device)
  const authFailMap = new Map<string, { count: number; lastSeen: number; ip: string | null; dev: string | null }>();
  for (const l of recent5m) {
    if ((l.status === 401 || l.status === 403) && l.path.includes("/auth/")) {
      const key = `${l.ipAddress || "unknown"}|${l.deviceId || "unknown"}`;
      const prev = authFailMap.get(key) || { count: 0, lastSeen: 0, ip: l.ipAddress || null, dev: l.deviceId || null };
      prev.count += 1;
      prev.lastSeen = Math.max(prev.lastSeen, l.ts);
      authFailMap.set(key, prev);
    }
  }
  for (const [key, item] of authFailMap.entries()) {
    if (item.count >= 5) {
      alerts.push({
        id: `AUTH_BRUTE_FORCE:${key}`,
        ruleCode: "AUTH_BRUTE_FORCE",
        severity: item.count >= 10 ? "CRITICAL" : "HIGH",
        title: "Indikasi Brute-Force Login / Auth",
        description: `${item.count}x kegagalan autentikasi (401/403) ke /auth/* dalam 5 menit terakhir.`,
        ipAddress: item.ip,
        deviceId: item.dev,
        count: item.count,
        lastSeenAt: item.lastSeen
      });
    }
  }

  // 2. TRAFFIC_SPIKE_IP (>= 60 req/menit dari 1 IP atau Device)
  const spikeMap = new Map<string, { count: number; lastSeen: number; ip: string | null; dev: string | null }>();
  for (const l of recent1m) {
    const key = l.ipAddress || l.deviceId || "";
    if (!key) continue;
    const prev = spikeMap.get(key) || { count: 0, lastSeen: 0, ip: l.ipAddress || null, dev: l.deviceId || null };
    prev.count += 1;
    prev.lastSeen = Math.max(prev.lastSeen, l.ts);
    spikeMap.set(key, prev);
  }
  for (const [key, item] of spikeMap.entries()) {
    if (item.count >= 60) {
      alerts.push({
        id: `TRAFFIC_SPIKE_IP:${key}`,
        ruleCode: "TRAFFIC_SPIKE_IP",
        severity: item.count >= 120 ? "HIGH" : "MEDIUM",
        title: "Lonjakan Traffic Klien Tidak Wajar",
        description: `${item.count} request dalam 1 menit dari satu klien (potensi scraping atau loop error).`,
        ipAddress: item.ip,
        deviceId: item.dev,
        count: item.count,
        lastSeenAt: item.lastSeen
      });
    }
  }

  // 3. SERVER_ERROR_BURST (>= 5x 5xx dalam 5 menit)
  const serverErrors = recent5m.filter((l) => l.status >= 500);
  if (serverErrors.length >= 5) {
    const latest = serverErrors.reduce((a, b) => (b.ts > a.ts ? b : a), serverErrors[0]);
    alerts.push({
      id: "SERVER_ERROR_BURST",
      ruleCode: "SERVER_ERROR_BURST",
      severity: "CRITICAL",
      title: "Ledakan Error Server (5xx)",
      description: `${serverErrors.length}x error HTTP 5xx terjadi dalam 5 menit terakhir.`,
      ipAddress: latest.ipAddress || null,
      deviceId: latest.deviceId || null,
      count: serverErrors.length,
      lastSeenAt: latest.ts
    });
  }

  // 4. SCANNER_404_PROBING (>= 10x 404 dalam 5 menit dari 1 IP)
  const probeMap = new Map<string, { count: number; lastSeen: number; ip: string | null; dev: string | null }>();
  for (const l of recent5m) {
    if (l.status === 404 && l.ipAddress) {
      const prev = probeMap.get(l.ipAddress) || { count: 0, lastSeen: 0, ip: l.ipAddress, dev: l.deviceId || null };
      prev.count += 1;
      prev.lastSeen = Math.max(prev.lastSeen, l.ts);
      probeMap.set(l.ipAddress, prev);
    }
  }
  for (const [ip, item] of probeMap.entries()) {
    if (item.count >= 10) {
      alerts.push({
        id: `SCANNER_404_PROBING:${ip}`,
        ruleCode: "SCANNER_404_PROBING",
        severity: "MEDIUM",
        title: "Indikasi Pemindaian Endpoint (404 Probing)",
        description: `${item.count}x request 404 Not Found dari IP ${ip} dalam 5 menit terakhir.`,
        ipAddress: ip,
        deviceId: item.dev,
        count: item.count,
        lastSeenAt: item.lastSeen
      });
    }
  }

  // 5. CROSS_TENANT_SPRAY (1 IP atau Device memicu 401/403 di >= 3 subdomain berbeda dalam 5 menit)
  const sprayMap = new Map<string, { tenants: Set<string>; count: number; lastSeen: number; ip: string | null; dev: string | null }>();
  for (const l of recent5m) {
    if ((l.status === 401 || l.status === 403) && l.tenantSubdomain) {
      const clientKey = l.deviceId || l.ipAddress || "";
      if (!clientKey) continue;
      const prev = sprayMap.get(clientKey) || {
        tenants: new Set<string>(),
        count: 0,
        lastSeen: 0,
        ip: l.ipAddress || null,
        dev: l.deviceId || null
      };
      prev.tenants.add(l.tenantSubdomain);
      prev.count += 1;
      prev.lastSeen = Math.max(prev.lastSeen, l.ts);
      sprayMap.set(clientKey, prev);
    }
  }
  for (const [key, item] of sprayMap.entries()) {
    if (item.tenants.size >= 3) {
      alerts.push({
        id: `CROSS_TENANT_SPRAY:${key}`,
        ruleCode: "CROSS_TENANT_SPRAY",
        severity: "HIGH",
        title: "Percobaan Akses Lintas Subdomain Tenant",
        description: `1 klien mencoba akses ditolak (401/403) pada ${item.tenants.size} subdomain apotek berbeda.`,
        ipAddress: item.ip,
        deviceId: item.dev,
        count: item.count,
        lastSeenAt: item.lastSeen
      });
    }
  }

  return alerts.sort((a, b) => {
    const diff = SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity];
    return diff !== 0 ? diff : b.lastSeenAt - a.lastSeenAt;
  });
}

export function buildTrafficAnomalySeries(
  logs: TrafficLogEntry[],
  bucketMinutes = 1,
  bucketCount = 15,
  nowMs = Date.now()
): TrafficAnomalySeriesPoint[] {
  const bucketMs = Math.max(1, bucketMinutes) * 60_000;
  const alignedEnd = Math.floor(nowMs / bucketMs) * bucketMs + bucketMs;
  const points: TrafficAnomalySeriesPoint[] = [];

  for (let i = bucketCount - 1; i >= 0; i -= 1) {
    const start = alignedEnd - (i + 1) * bucketMs;
    const end = alignedEnd - i * bucketMs;
    const inBucket = logs.filter((l) => l.ts >= start && l.ts < end);
    let errorCount = 0;
    let score = 0;
    for (const l of inBucket) {
      if (l.status >= 500) {
        errorCount += 1;
        score += 15;
      } else if (l.status === 401 || l.status === 403) {
        errorCount += 1;
        score += 10;
      } else if (l.status >= 400) {
        errorCount += 1;
        score += 4;
      }
    }
    const d = new Date(start);
    const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    points.push({
      label,
      totalCount: inBucket.length,
      errorCount,
      anomalyScore: Math.min(100, score)
    });
  }

  return points;
}
