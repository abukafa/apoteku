import { describe, expect, it } from "bun:test";
import {
  buildTrafficAnomalySeries,
  canAccessRoute,
  computePercentile,
  computeTrafficSummary,
  detectTrafficAnomalies,
  filterTrafficLogs,
  type TrafficLogEntry
} from "../index.js";

const SAMPLE_LOGS: TrafficLogEntry[] = [
  { id: "1", ts: new Date("2026-12-25T10:00:00").getTime(), method: "GET", path: "/api/pos/bootstrap", status: 200, durationMs: 18, tenantSubdomain: "sehat", userRole: "CASHIER", ipAddress: "10.0.0.1", deviceId: "dev-kasir-1" },
  { id: "2", ts: new Date("2026-12-25T10:05:00").getTime(), method: "POST", path: "/api/pos/sync-sales", status: 201, durationMs: 42, tenantSubdomain: "sehat", userRole: "CASHIER", ipAddress: "10.0.0.1", deviceId: "dev-kasir-1" },
  { id: "3", ts: new Date("2026-12-24T15:00:00").getTime(), method: "GET", path: "/api/console/system/health", status: 403, durationMs: 6, tenantSubdomain: "sehat", userRole: "OWNER", ipAddress: "192.168.1.99", deviceId: "dev-owner-2" },
  { id: "4", ts: new Date("2026-12-25T11:00:00").getTime(), method: "POST", path: "/api/console/billing/upgrade", status: 500, durationMs: 180, tenantSubdomain: "jaya", userRole: "OWNER", ipAddress: "172.16.0.5", deviceId: "dev-jaya-1" }
];

describe("Telemetry Calculations & /console/system Route RBAC", () => {
  it("computes P95 latency and summary metrics accurately", () => {
    expect(computePercentile([], 95)).toBe(0);
    expect(computePercentile([10, 20, 30, 40, 100], 95)).toBe(100);
    expect(computePercentile([10, 20, 30, 40, 100], 50)).toBe(30);

    const summary = computeTrafficSummary(SAMPLE_LOGS);
    expect(summary.total).toBe(4);
    expect(summary.error4xxCount).toBe(1);
    expect(summary.error5xxCount).toBe(1);
    expect(summary.errorRatePercent).toBe(50);
    expect(summary.p95Ms).toBe(180);
  });

  it("filters traffic logs by status group, date range, IP, deviceId, and search query", () => {
    expect(filterTrafficLogs(SAMPLE_LOGS, { statusGroup: "2XX" }).length).toBe(2);
    expect(filterTrafficLogs(SAMPLE_LOGS, { statusGroup: "4XX" }).length).toBe(1);
    expect(filterTrafficLogs(SAMPLE_LOGS, { statusGroup: "5XX" }).length).toBe(1);
    expect(filterTrafficLogs(SAMPLE_LOGS, { search: "jaya" }).length).toBe(1);
    expect(filterTrafficLogs(SAMPLE_LOGS, { search: "dev-owner-2" }).length).toBe(1);
    expect(filterTrafficLogs(SAMPLE_LOGS, { dateFrom: "2026-12-25", dateTo: "2026-12-25" }).length).toBe(3);
    expect(filterTrafficLogs(SAMPLE_LOGS, { dateFrom: "2026-12-24", dateTo: "2026-12-24" }).length).toBe(1);
    expect(filterTrafficLogs(SAMPLE_LOGS, { statusGroup: "2XX", search: "upgrade" }).length).toBe(0);
  });

  it("detects auth brute force, server error burst, 404 probing, and cross-tenant spray anomalies", () => {
    const now = new Date("2026-12-25T12:00:00Z").getTime();
    const attackLogs: TrafficLogEntry[] = [
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `bf-${i}`,
        ts: now - i * 5000,
        method: "POST",
        path: "/api/auth/login",
        status: 401,
        durationMs: 12,
        tenantSubdomain: "sehat",
        userRole: null,
        ipAddress: "203.0.113.10",
        deviceId: "dev-bot-9"
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `err-${i}`,
        ts: now - i * 4000,
        method: "GET",
        path: "/api/pos/bootstrap",
        status: 500,
        durationMs: 95,
        tenantSubdomain: "sehat",
        userRole: "CASHIER",
        ipAddress: "10.0.0.2",
        deviceId: "dev-k2"
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `p404-${i}`,
        ts: now - i * 3000,
        method: "GET",
        path: `/api/secret-${i}`,
        status: 404,
        durationMs: 5,
        tenantSubdomain: null,
        userRole: null,
        ipAddress: "198.51.100.7",
        deviceId: null
      })),
      ...["t1", "t2", "t3"].map((sub, i) => ({
        id: `sp-${i}`,
        ts: now - i * 2000,
        method: "GET",
        path: "/api/dashboard",
        status: 403,
        durationMs: 7,
        tenantSubdomain: sub,
        userRole: "OWNER",
        ipAddress: "192.0.2.88",
        deviceId: "dev-spray-1"
      }))
    ];

    const alerts = detectTrafficAnomalies(attackLogs, now);
    const codes = alerts.map((a) => a.ruleCode);
    expect(codes).toContain("AUTH_BRUTE_FORCE");
    expect(codes).toContain("SERVER_ERROR_BURST");
    expect(codes).toContain("SCANNER_404_PROBING");
    expect(codes).toContain("CROSS_TENANT_SPRAY");

    const series = buildTrafficAnomalySeries(attackLogs, 1, 10, now);
    expect(series.length).toBe(10);
    expect(series.some((pt) => pt.errorCount > 0 && pt.anomalyScore > 0)).toBe(true);

    // Trafik normal tidak boleh memicu alert
    expect(detectTrafficAnomalies(SAMPLE_LOGS.slice(0, 2), now).length).toBe(0);
  });

  it("restricts /console/system/* frontend routes strictly to SUPERADMIN", () => {
    expect(canAccessRoute("SUPERADMIN", "/console/system/health").allowed).toBe(true);
    expect(canAccessRoute("SUPERADMIN", "/console/system/logs").allowed).toBe(true);
    expect(canAccessRoute("SUPERADMIN", "/console/system/maintenance").allowed).toBe(true);
    expect(canAccessRoute("SUPERADMIN", "/console/system/impersonation").allowed).toBe(true);

    expect(canAccessRoute("OWNER", "/console/system/health").allowed).toBe(false);
    expect(canAccessRoute("OWNER", "/console/system/impersonation").allowed).toBe(false);
    expect(canAccessRoute("CASHIER", "/console/system/logs").allowed).toBe(false);
    expect(canAccessRoute("GUEST", "/console/system/maintenance").allowed).toBe(false);
    // OWNER tetap boleh ke /console & /console/billing
    expect(canAccessRoute("OWNER", "/console/billing").allowed).toBe(true);
  });
});
