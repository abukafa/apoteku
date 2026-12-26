import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { db, schema } from "@apoteku/db";
import { eq, inArray } from "drizzle-orm";

let app: any;
const SUFFIX = `${Date.now().toString(36)}`;
const SUPER_ID = crypto.randomUUID();
const OWNER_ID = crypto.randomUUID();
const TENANT_ID = crypto.randomUUID();

async function callSystemApi(path: string, userId: string) {
  const res = await app.handle(
    new Request(`http://localhost:3001${path}`, {
      method: "GET",
      headers: {
        "x-user-id": userId,
        "x-tenant-id": TENANT_ID
      }
    })
  );
  return { status: res.status, json: await res.json() };
}

beforeAll(async () => {
  process.env.APOTEKU_TEST_NO_LISTEN = "1";
  const mod = await import("../index.js");
  app = mod.app;

  await db.insert(schema.tenants).values({
    id: TENANT_ID,
    code: `SYS-${SUFFIX}`.toUpperCase(),
    subdomain: `sys-${SUFFIX}`,
    name: `Sys Test ${SUFFIX}`,
    isActive: true
  });

  await db.insert(schema.users).values([
    {
      id: SUPER_ID,
      tenantId: null,
      branchId: null,
      username: `sup_sys_${SUFFIX}`,
      email: `sup-sys-${SUFFIX}@apoteku.test`,
      passwordHash: "hash",
      fullName: "Super System",
      role: "SUPERADMIN",
      isActive: true
    },
    {
      id: OWNER_ID,
      tenantId: TENANT_ID,
      branchId: null,
      username: `own_sys_${SUFFIX}`,
      email: `own-sys-${SUFFIX}@apoteku.test`,
      passwordHash: "hash",
      fullName: "Owner System",
      role: "OWNER",
      isActive: true
    }
  ]);
});

afterAll(async () => {
  await db.delete(schema.users).where(inArray(schema.users.id, [SUPER_ID, OWNER_ID]));
  await db.delete(schema.tenants).where(eq(schema.tenants.id, TENANT_ID));
});

describe("Console System Maintenance APIs & Strict RBAC", () => {
  it("allows SUPERADMIN to read /system/health with VPS specs & resourceSeries, and blocks OWNER", async () => {
    const denied = await callSystemApi("/api/console/system/health", OWNER_ID);
    expect(denied.status).toBe(403);

    const ok = await callSystemApi("/api/console/system/health", SUPER_ID);
    expect(ok.status).toBe(200);
    expect(ok.json.success).toBe(true);
    expect(ok.json.data.vps.hostname).toBeTruthy();
    expect(ok.json.data.vps.cpuCores).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(ok.json.data.resourceSeries)).toBe(true);
    expect(ok.json.data.resourceSeries.length).toBeGreaterThanOrEqual(12);
    expect(ok.json.data.database.connected).toBe(true);
  });

  it("allows SUPERADMIN to read /system/logs & /system/impersonations, and blocks OWNER", async () => {
    expect((await callSystemApi("/api/console/system/logs", OWNER_ID)).status).toBe(403);
    expect((await callSystemApi("/api/console/system/impersonations", OWNER_ID)).status).toBe(403);

    const logsRes = await callSystemApi("/api/console/system/logs?statusGroup=ALL", SUPER_ID);
    expect(logsRes.status).toBe(200);
    expect(logsRes.json.success).toBe(true);
    expect(Array.isArray(logsRes.json.data.logs)).toBe(true);
    expect(Array.isArray(logsRes.json.data.anomalies)).toBe(true);
    expect(Array.isArray(logsRes.json.data.anomalySeries)).toBe(true);

    // Uji pelacakan IP & Device ID dari header serta filter tanggal
    const tracked = await app.handle(
      new Request("http://localhost:3001/api/console/system/health", {
        method: "GET",
        headers: {
          "x-user-id": SUPER_ID,
          "x-tenant-id": TENANT_ID,
          "x-forwarded-for": "203.0.113.42",
          "x-device-id": "dev-test-client-99"
        }
      })
    );
    expect(tracked.status).toBe(200);

    const today = new Date().toISOString().slice(0, 10);
    const filteredRes = await callSystemApi(
      `/api/console/system/logs?search=dev-test-client-99&dateFrom=${today}&dateTo=${today}`,
      SUPER_ID
    );
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.json.data.logs.length).toBeGreaterThanOrEqual(1);
    expect(filteredRes.json.data.logs[0].ipAddress).toBe("203.0.113.42");
    expect(filteredRes.json.data.logs[0].deviceId).toBe("dev-test-client-99");

    const impRes = await callSystemApi("/api/console/system/impersonations", SUPER_ID);
    expect(impRes.status).toBe(200);
    expect(impRes.json.success).toBe(true);
    expect(Array.isArray(impRes.json.data)).toBe(true);
  });

  it("allows SUPERADMIN to manage /settings/rbac & /settings/config, blocks self-disable, and denies OWNER", async () => {
    const ownerRbac = await callSystemApi("/api/console/settings/rbac/users?scope=platform", OWNER_ID);
    expect(ownerRbac.status).toBe(403);

    const ownerConfig = await callSystemApi("/api/console/settings/config", OWNER_ID);
    expect(ownerConfig.status).toBe(403);

    const superRbac = await callSystemApi("/api/console/settings/rbac/users?scope=platform", SUPER_ID);
    expect(superRbac.status).toBe(200);
    expect(superRbac.json.success).toBe(true);
    expect(Array.isArray(superRbac.json.data.items)).toBe(true);

    // Self-deactivation must be rejected
    const selfDisable = await app.handle(
      new Request(`http://localhost:3001/api/console/settings/rbac/users/${SUPER_ID}`, {
        method: "PATCH",
        headers: {
          "x-user-id": SUPER_ID,
          "x-tenant-id": TENANT_ID,
          "content-type": "application/json"
        },
        body: JSON.stringify({ isActive: false })
      })
    );
    expect(selfDisable.status).toBe(400);

    const getCfg = await callSystemApi("/api/console/settings/config", SUPER_ID);
    expect(getCfg.status).toBe(200);
    expect(getCfg.json.success).toBe(true);
    expect(typeof getCfg.json.data.config.defaultTrialDays).toBe("number");

    const putCfg = await app.handle(
      new Request("http://localhost:3001/api/console/settings/config", {
        method: "PUT",
        headers: {
          "x-user-id": SUPER_ID,
          "x-tenant-id": TENANT_ID,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          platformName: getCfg.json.data.config.platformName,
          baseDomain: getCfg.json.data.config.baseDomain,
          supportEmail: getCfg.json.data.config.supportEmail || "support@apoteku.id",
          supportWhatsapp: getCfg.json.data.config.supportWhatsapp || "",
          defaultTrialDays: 5,
          allowPublicRegistration: true,
          impersonationMaxMinutes: 60
        })
      })
    );
    expect(putCfg.status).toBe(200);
    const putCfgJson = (await putCfg.json()) as any;
    expect(putCfgJson.data.config.defaultTrialDays).toBe(5);

    // Restore defaultTrialDays back to 3 so other tests expecting 3-day trial remain unaffected
    await app.handle(
      new Request("http://localhost:3001/api/console/settings/config", {
        method: "PUT",
        headers: {
          "x-user-id": SUPER_ID,
          "x-tenant-id": TENANT_ID,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          platformName: getCfg.json.data.config.platformName,
          baseDomain: getCfg.json.data.config.baseDomain,
          supportEmail: getCfg.json.data.config.supportEmail || "support@apoteku.id",
          supportWhatsapp: getCfg.json.data.config.supportWhatsapp || "",
          defaultTrialDays: 3,
          allowPublicRegistration: true,
          impersonationMaxMinutes: 60
        })
      })
    );
  });

  it("allows SUPERADMIN to read, customize, and reset RBAC matrix overrides, and blocks OWNER", async () => {
    const ownerMatrix = await callSystemApi("/api/console/settings/rbac/matrix", OWNER_ID);
    expect(ownerMatrix.status).toBe(403);

    const getRes = await callSystemApi("/api/console/settings/rbac/matrix", SUPER_ID);
    expect(getRes.status).toBe(200);
    expect(getRes.json.success).toBe(true);
    expect(Array.isArray(getRes.json.data.defaults.CASHIER)).toBe(true);

    const cashierDefault = getRes.json.data.defaults.CASHIER as string[];
    const customCashier = Array.from(new Set([...cashierDefault, "reports:sales:view"]));

    const putRes = await app.handle(
      new Request("http://localhost:3001/api/console/settings/rbac/matrix", {
        method: "PUT",
        headers: {
          "x-user-id": SUPER_ID,
          "x-tenant-id": TENANT_ID,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          overrides: {
            CASHIER: [...customCashier, "inventory:adjust", "console:platform:manage"]
          }
        })
      })
    );
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as any;
    expect(putJson.data.effective.CASHIER).toContain("reports:sales:view");
    expect(putJson.data.effective.CASHIER).not.toContain("inventory:adjust");
    expect(putJson.data.effective.CASHIER).not.toContain("console:platform:manage");

    // Reset kembali ke default
    const resetRes = await app.handle(
      new Request("http://localhost:3001/api/console/settings/rbac/matrix/reset", {
        method: "POST",
        headers: {
          "x-user-id": SUPER_ID,
          "x-tenant-id": TENANT_ID,
          "content-type": "application/json"
        },
        body: JSON.stringify({ role: "CASHIER" })
      })
    );
    expect(resetRes.status).toBe(200);
    const resetJson = (await resetRes.json()) as any;
    expect(resetJson.data.overrides.CASHIER).toBeUndefined();
    expect(resetJson.data.effective.CASHIER).not.toContain("reports:sales:view");
  });
});
