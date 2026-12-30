import { describe, expect, it } from "bun:test";
import {
  detectErrorZone,
  classifyErrorCode,
  resolveDynamicError,
  buildDiagnosticReportText
} from "../errors/http-error-catalog.js";

describe("Dynamic HTTP & System Error Catalog (@apoteku/core)", () => {
  it("mendeteksi zona store, console, dan public secara akurat dari pathname", () => {
    expect(detectErrorZone("/store")).toBe("store");
    expect(detectErrorZone("/store/pos")).toBe("store");
    expect(detectErrorZone("/console")).toBe("console");
    expect(detectErrorZone("/console/tenants")).toBe("console");
    expect(detectErrorZone("/login")).toBe("public");
    expect(detectErrorZone("/")).toBe("public");
    expect(detectErrorZone(null)).toBe("public");
  });

  it("memetakan seluruh error 4xx (400, 401, 403 RBAC/Suspended/Subdomain, 404, 408, 429, 4xx umum)", () => {
    const e400 = resolveDynamicError({ status: 400, message: "Format tanggal faktur tidak valid", path: "/store/pembelian" });
    expect(e400.kind).toBe("BAD_REQUEST");
    expect(e400.statusCode).toBe(400);
    expect(e400.description).toContain("Format tanggal faktur tidak valid");

    const e401 = resolveDynamicError({ status: 401, code: "UNAUTHORIZED", path: "/store" });
    expect(e401.kind).toBe("UNAUTHORIZED");
    expect(e401.statusCode).toBe(401);
    expect(e401.retryable).toBe(false);

    const e403Rbac = resolveDynamicError({
      status: 403,
      code: "FORBIDDEN",
      path: "/store/keuangan",
      userRole: "CASHIER",
      requiredPermission: "finance:read"
    });
    expect(e403Rbac.kind).toBe("FORBIDDEN");
    expect(e403Rbac.description).toContain("CASHIER");
    expect(e403Rbac.description).toContain("finance:read");

    const e403Sub = resolveDynamicError({
      status: 403,
      code: "BLOCKED_SUBDOMAIN",
      subdomain: "tokoacak",
      rootDomain: "apoteku.id"
    });
    expect(e403Sub.kind).toBe("BLOCKED_SUBDOMAIN");
    expect(e403Sub.description).toContain("tokoacak.apoteku.id");

    const e403Susp = resolveDynamicError({
      status: 403,
      code: "TENANT_SUSPENDED",
      message: "Langganan kedaluwarsa sejak 1 Des 2026"
    });
    expect(e403Susp.kind).toBe("TENANT_SUSPENDED");
    expect(e403Susp.description).toContain("Langganan kedaluwarsa");

    const e404Console = resolveDynamicError({ status: 404, path: "/console/tidak-ada" });
    expect(e404Console.kind).toBe("NOT_FOUND");
    expect(e404Console.zone).toBe("console");
    expect(e404Console.title).toContain("Apoteku Console");
    expect(e404Console.description).toContain("/console/tidak-ada");

    const e408 = resolveDynamicError({ status: 408 });
    expect(e408.kind).toBe("REQUEST_TIMEOUT");

    const e429 = resolveDynamicError({ status: 429 });
    expect(e429.kind).toBe("TOO_MANY_REQUESTS");

    const e418 = resolveDynamicError({ status: 418, path: "/store/xyz" });
    expect(e418.kind).toBe("CLIENT_ERROR_GENERIC");
    expect(e418.statusCode).toBe(418);
  });

  it("memetakan seluruh error 5xx, MAINTENANCE_MODE dengan jadwal, DB_DISCONNECTED, dan OFFLINE", () => {
    const maint = resolveDynamicError({
      status: 503,
      code: "MAINTENANCE_MODE",
      message: "Upgrade database v2 sedang berjalan",
      scheduledAt: "2026-12-21T14:00:00.000Z",
      path: "/store/pos"
    });
    expect(maint.kind).toBe("MAINTENANCE_MODE");
    expect(maint.showMaintenanceSchedule).toBe(true);
    expect(maint.scheduledAtFormatted).not.toBeNull();
    expect(maint.description).toBe("Upgrade database v2 sedang berjalan");

    const dbDown = resolveDynamicError({
      status: 503,
      path: "/console/tenants",
      healthProbe: {
        checkedAt: "2026-12-21T03:00:00.000Z",
        reachable: true,
        status: "degraded",
        db: "disconnected"
      }
    });
    expect(dbDown.kind).toBe("DB_DISCONNECTED");
    expect(dbDown.title).toContain("PostgreSQL");

    const e500 = resolveDynamicError({ status: 500, message: "Internal Error", errorId: "ERR-TEST-1" });
    expect(e500.kind).toBe("INTERNAL_SERVER_ERROR");
    expect(e500.description).not.toBe("Internal Error"); // pesan generik diganti deskripsi informatif
    expect(e500.technicalSummary.errorId).toBe("ERR-TEST-1");

    expect(classifyErrorCode({ status: 502 })).toBe("BAD_GATEWAY");
    expect(classifyErrorCode({ status: 504 })).toBe("GATEWAY_TIMEOUT");
    expect(classifyErrorCode({ status: 507 })).toBe("SERVER_ERROR_GENERIC");

    const offline = resolveDynamicError({ browserOnline: false, path: "/console" });
    expect(offline.kind).toBe("OFFLINE");
    expect(offline.zone).toBe("console");
    expect(offline.statusLabel).toBe("OFFLINE");
  });

  it("membangun teks laporan diagnostik lengkap tanpa kehilangan errorId & status health", () => {
    const probe = {
      checkedAt: "2026-12-21T03:00:00.000Z",
      reachable: true,
      status: "degraded" as const,
      db: "disconnected" as const,
      maintenance: { active: false }
    };
    const resolved = resolveDynamicError({
      status: 503,
      code: "DB_DISCONNECTED",
      path: "/store/stok",
      endpoint: "/api/products",
      errorId: "ERR-DIAG-99",
      userRole: "OWNER",
      subdomain: "hafidzfarma",
      healthProbe: probe
    });
    const report = buildDiagnosticReportText(resolved, probe);
    expect(report).toContain("ERR-DIAG-99");
    expect(report).toContain("/store/stok");
    expect(report).toContain("/api/products");
    expect(report).toContain("Health DB    : disconnected");
  });
});
