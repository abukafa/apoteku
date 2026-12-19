import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db, schema } from "@apoteku/db";
import { eq, inArray } from "drizzle-orm";

let app: any;

const SUFFIX = `${Date.now().toString(36)}`;
const TENANT_A_ID = crypto.randomUUID();
const TENANT_B_ID = crypto.randomUUID();
const BRANCH_A_ID = crypto.randomUUID();
const BRANCH_B_ID = crypto.randomUUID();
const LOC_A_ID = crypto.randomUUID();
const LOC_B_ID = crypto.randomUUID();
const OWNER_A_ID = crypto.randomUUID();
const OWNER_B_ID = crypto.randomUUID();
const CASHIER_A_ID = crypto.randomUUID();
const PROD_A_ID = crypto.randomUUID();
const PROD_B_ID = crypto.randomUUID();
const PLAN_ID = crypto.randomUUID();

const SUBDOMAIN_A = `test-iso-a-${SUFFIX}`;
const SUBDOMAIN_B = `test-iso-b-${SUFFIX}`;
const SHARED_EMAIL = `shared-${SUFFIX}@apoteku.test`;

async function callApi(
  path: string,
  options: {
    method?: string;
    host?: string;
    userId?: string;
    tenantId?: string;
    branchId?: string;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-tenant-host": options.host || `${SUBDOMAIN_A}.localhost:5173`
  };
  if (options.userId) headers["x-user-id"] = options.userId;
  if (options.tenantId) headers["x-tenant-id"] = options.tenantId;
  if (options.branchId) headers["x-branch-id"] = options.branchId;

  const res = await app.handle(
    new Request(`http://localhost:3001${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    })
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

beforeAll(async () => {
  process.env.APOTEKU_TEST_NO_LISTEN = "1";
  const mod = await import("../index.js");
  app = mod.app;

  // Create isolated plan & 2 ephemeral tenants
  await db.insert(schema.subscriptionPlans).values({
    id: PLAN_ID,
    code: `TEST_PLAN_${SUFFIX.toUpperCase()}`,
    name: "Test Isolation Plan",
    billingCycle: "MONTHLY",
    price: "100000",
    maxBranches: 3,
    trialDays: 0,
    isActive: true
  });

  await db.insert(schema.tenants).values([
    {
      id: TENANT_A_ID,
      code: `TA-${SUFFIX}`.toUpperCase(),
      subdomain: SUBDOMAIN_A,
      name: `Apotek Test A ${SUFFIX}`,
      isActive: true
    },
    {
      id: TENANT_B_ID,
      code: `TB-${SUFFIX}`.toUpperCase(),
      subdomain: SUBDOMAIN_B,
      name: `Apotek Test B ${SUFFIX}`,
      isActive: true
    }
  ]);

  await db.insert(schema.tenantSubscriptions).values([
    {
      tenantId: TENANT_A_ID,
      planId: PLAN_ID,
      status: "ACTIVE",
      maxBranches: 3
    },
    {
      tenantId: TENANT_B_ID,
      planId: PLAN_ID,
      status: "SUSPENDED",
      maxBranches: 3
    }
  ]);

  await db.insert(schema.branches).values([
    { id: BRANCH_A_ID, tenantId: TENANT_A_ID, code: "CAB-A1", name: "Cabang A1" },
    { id: BRANCH_B_ID, tenantId: TENANT_B_ID, code: "CAB-B1", name: "Cabang B1" }
  ]);

  await db.insert(schema.inventoryLocations).values([
    {
      id: LOC_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      code: "DEPO-UTAMA",
      name: "Gudang A1",
      isDefault: true
    },
    {
      id: LOC_B_ID,
      tenantId: TENANT_B_ID,
      branchId: BRANCH_B_ID,
      code: "DEPO-UTAMA",
      name: "Gudang B1",
      isDefault: true
    }
  ]);

  await db.insert(schema.users).values([
    {
      id: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: null,
      username: `ownera_${SUFFIX}`,
      fullName: "Owner Tenant A",
      email: SHARED_EMAIL,
      role: "OWNER",
      pin: "123456",
      isActive: true
    },
    {
      id: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      username: `kasira_${SUFFIX}`,
      fullName: "Kasir Tenant A",
      email: `kasira-${SUFFIX}@apoteku.test`,
      role: "CASHIER",
      pin: "123456",
      isActive: true
    },
    {
      id: OWNER_B_ID,
      tenantId: TENANT_B_ID,
      branchId: null,
      username: `ownerb_${SUFFIX}`,
      fullName: "Owner Tenant B",
      email: `ownerb-${SUFFIX}@apoteku.test`,
      role: "OWNER",
      pin: "123456",
      isActive: true
    }
  ]);

  await db.insert(schema.products).values([
    {
      id: PROD_A_ID,
      tenantId: TENANT_A_ID,
      sku: `SKU-A-${SUFFIX}`,
      name: `Paracetamol Tenant A ${SUFFIX}`,
      baseUnit: "TABLET"
    },
    {
      id: PROD_B_ID,
      tenantId: TENANT_B_ID,
      sku: `SKU-B-${SUFFIX}`,
      name: `Amoxicillin Tenant B ${SUFFIX}`,
      baseUnit: "KAPSUL"
    }
  ]);
});

afterAll(async () => {
  await db.delete(schema.tenants).where(inArray(schema.tenants.id, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.subscriptionPlans).where(eq(schema.subscriptionPlans.id, PLAN_ID));
});

describe("Multi-Tenant Isolation & Security E2E", () => {
  test("menolak spoofing header x-tenant-id lintas tenant dengan HTTP 403", async () => {
    const res = await callApi("/api/products", {
      host: `${SUBDOMAIN_A}.localhost:5173`,
      userId: OWNER_A_ID,
      tenantId: TENANT_B_ID
    });
    expect(res.status).toBe(403);
    expect(["TENANT_MISMATCH", "TENANT_SPOOF_BLOCKED"]).toContain(res.json?.error);
  });

  test("menolak akses subdomain tenant lain oleh user Tenant A dengan HTTP 403", async () => {
    const res = await callApi("/api/products", {
      host: `${SUBDOMAIN_B}.localhost:5173`,
      userId: OWNER_A_ID,
      tenantId: TENANT_B_ID
    });
    expect(res.status).toBe(403);
    expect(["TENANT_MISMATCH", "TENANT_SPOOF_BLOCKED"]).toContain(res.json?.error);
  });

  test("isolasi katalog produk & POS bootstrap: Tenant A hanya melihat produk Tenant A dengan success=true", async () => {
    const [res, bootstrapRes] = await Promise.all([
      callApi("/api/products", {
        host: `${SUBDOMAIN_A}.localhost:5173`,
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID
      }),
      callApi(`/api/pos/bootstrap?branch_id=${BRANCH_A_ID}&include_all_units=1`, {
        host: `${SUBDOMAIN_A}.localhost:5173`,
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID,
        branchId: BRANCH_A_ID
      })
    ]);
    expect(res.status).toBe(200);
    const ids = (res.json?.data || []).map((p: any) => p.id);
    expect(ids).toContain(PROD_A_ID);
    expect(ids).not.toContain(PROD_B_ID);

    expect(bootstrapRes.status).toBe(200);
    expect(bootstrapRes.json?.success).toBe(true);
    const bootProdIds = (bootstrapRes.json?.data?.products || []).map((p: any) => p.id);
    expect(bootProdIds).toContain(PROD_A_ID);
    expect(bootProdIds).not.toContain(PROD_B_ID);
  });

  test("isolasi mutasi: Tenant A tidak bisa memodifikasi atau memanggil opname/transfer untuk produk Tenant B", async () => {
    const res = await callApi("/api/inventory/opname", {
      method: "POST",
      host: `${SUBDOMAIN_A}.localhost:5173`,
      userId: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      body: {
        branchId: BRANCH_A_ID,
        reason: "Cross tenant test",
        items: [
          {
            productId: PROD_B_ID,
            systemQty: 10,
            actualQty: 99,
            batchNo: "CROSS-01"
          }
        ]
      }
    });
    expect(res.json?.success).toBe(false);
  });

  test("1 email = 1 akun global ditolak database ketika mendaftarkan email sama lintas tenant", async () => {
    let duplicateBlocked = false;
    try {
      await db.insert(schema.users).values({
        id: crypto.randomUUID(),
        tenantId: TENANT_B_ID,
        username: `dup_${SUFFIX}`,
        fullName: "Duplikat Email Lintas Tenant",
        email: SHARED_EMAIL.toUpperCase(),
        role: "GUEST",
        isActive: true
      });
    } catch {
      duplicateBlocked = true;
    }
    expect(duplicateBlocked).toBe(true);
  });

  test("pendaftaran publik di tenant aktif selalu dipaksa menjadi GUEST setelah user pertama (anti-eskalasi role)", async () => {
    const res = await callApi("/api/auth/register", {
      method: "POST",
      host: `${SUBDOMAIN_A}.localhost:5173`,
      body: {
        fullName: "Pendaftar Tamu",
        username: `tamu_${SUFFIX}`,
        email: `tamu-${SUFFIX}@apoteku.test`,
        password: "Password123!",
        role: "OWNER",
        branchId: BRANCH_A_ID
      }
    });
    expect(res.status).toBe(200);
    expect(res.json?.success).toBe(true);
    expect(res.json?.data?.user?.role).toBe("GUEST");

    // Cleanup registered guest
    const createdId = res.json?.data?.user?.id;
    if (createdId) {
      await db.delete(schema.users).where(eq(schema.users.id, createdId));
    }
  });

  test("tenant SUSPENDED: OWNER diblokir akses operasional (403 TENANT_SUSPENDED) tetapi tetap diizinkan masuk /api/console/billing/overview", async () => {
    const blockedOp = await callApi("/api/products", {
      host: `${SUBDOMAIN_B}.localhost:5173`,
      userId: OWNER_B_ID,
      tenantId: TENANT_B_ID
    });
    expect(blockedOp.status).toBe(403);
    expect(blockedOp.json?.error).toBe("TENANT_SUSPENDED");

    const allowedConsole = await callApi("/api/console/billing/overview", {
      host: `${SUBDOMAIN_B}.localhost:5173`,
      userId: OWNER_B_ID,
      tenantId: TENANT_B_ID
    });
    expect(allowedConsole.status).toBe(200);
    expect(allowedConsole.json?.success).toBe(true);
  });

  test("laporan keuangan & pareto & notifikasi terisolasi per tenant", async () => {
    const [finRes, parRes, notifRes] = await Promise.all([
      callApi("/api/reports/financial", {
        host: `${SUBDOMAIN_A}.localhost:5173`,
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID
      }),
      callApi("/api/reports/pareto", {
        host: `${SUBDOMAIN_A}.localhost:5173`,
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID
      }),
      callApi("/api/notifications", {
        host: `${SUBDOMAIN_A}.localhost:5173`,
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID
      })
    ]);

    expect(finRes.status).toBe(200);
    expect(finRes.json?.success).toBe(true);
    expect(parRes.status).toBe(200);
    const paretoProductIds = (parRes.json?.data || []).map((r: any) => r.name);
    expect(paretoProductIds.join("|")).not.toContain(`Amoxicillin Tenant B ${SUFFIX}`);
    expect(notifRes.status).toBe(200);
  });
});
