import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db, schema } from "@apoteku/db";
import { eq, inArray } from "drizzle-orm";
import { invalidateTenantStatusCache } from "../middleware/tenant.js";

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
    userRole?: string;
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
  if (options.userRole) headers["x-user-role"] = options.userRole;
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

  test("kuota cabang/user & diskon subscription (Pro per-cabang + voucher + blokir non-Superadmin)", async () => {
    // 1. Non-SUPERADMIN (OWNER) ditolak mengatur diskon manual tenant
    const forbiddenDisc = await callApi(`/api/console/tenants/${TENANT_A_ID}/discount`, {
      method: "PATCH",
      host: `${SUBDOMAIN_A}.localhost:5173`,
      userId: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      body: {
        discountType: "PERCENT",
        discountValue: 50,
        voucherCode: "CURANG50"
      }
    });
    expect(forbiddenDisc.status).toBe(403);

    // 2. Simulasi batas paket Starter (1 cabang, maks 1 user terpakai) -> blokir cabang ke-2 & registrasi user ke-2
    await db
      .update(schema.tenantSubscriptions)
      .set({ maxBranches: 1, maxUsers: 1, userQuotaPerBranch: 0 })
      .where(eq(schema.tenantSubscriptions.tenantId, TENANT_A_ID));

    const blockedBranch = await callApi("/api/branches", {
      method: "POST",
      host: `${SUBDOMAIN_A}.localhost:5173`,
      userId: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      body: { code: `CAB2_${SUFFIX}`.slice(0, 12), name: "Cabang Limit Test" }
    });
    expect(blockedBranch.status).toBe(403);

    const blockedUser = await callApi("/api/auth/register", {
      method: "POST",
      host: `${SUBDOMAIN_A}.localhost:5173`,
      body: {
        fullName: "Staf Kelebihan Kuota",
        username: `over_${SUFFIX}`,
        email: `over-${SUFFIX}@apoteku.test`,
        password: "Password123!",
        branchId: BRANCH_A_ID
      }
    });
    expect(blockedUser.status).toBe(403);

    // 3. Simulasi paket Pro (PER_BRANCH 150k, 2 cabang) + diskon 20% voucher PROMO20 pada upgrade invoice
    const extraBranchId = crypto.randomUUID();
    await db.insert(schema.branches).values({
      id: extraBranchId,
      tenantId: TENANT_A_ID,
      code: `C2-${SUFFIX}`.slice(0, 12),
      name: "Cabang Kedua Pro"
    });
    await db
      .update(schema.tenantSubscriptions)
      .set({
        maxBranches: 0,
        maxUsers: 0,
        userQuotaPerBranch: 3,
        discountType: "PERCENT",
        discountValue: "20",
        voucherCode: "PROMO20",
        discountNotes: "Diskon Mitra 20%"
      })
      .where(eq(schema.tenantSubscriptions.tenantId, TENANT_A_ID));

    const [proPlan] = await db
      .select()
      .from(schema.subscriptionPlans)
      .where(eq(schema.subscriptionPlans.code, "PRO_MONTHLY"))
      .limit(1);
    expect(proPlan).toBeTruthy();

    const upgradeRes = await callApi("/api/console/billing/upgrade", {
      method: "POST",
      host: `${SUBDOMAIN_A}.localhost:5173`,
      userId: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      body: { planId: proPlan!.id, paymentMethod: "QRIS" }
    });
    expect(upgradeRes.status).toBe(200);
    expect(upgradeRes.json?.success).toBe(true);
    // 2 cabang x 150.000 = 300.000 dasar, -20% = 240.000
    expect(Number(upgradeRes.json?.data?.invoice?.baseAmount)).toBe(300000);
    expect(Number(upgradeRes.json?.data?.invoice?.discountAmount)).toBe(60000);
    expect(Number(upgradeRes.json?.data?.invoice?.amount)).toBe(240000);
    expect(upgradeRes.json?.data?.invoice?.voucherCode).toBe("PROMO20");
  });

  test("public plans, self-register tenant (trial 3 hari -> auto-block setelah 3 hari), idempoten invoice UNPAID & submit-payment", async () => {
    const publicPlansRes = await callApi("/api/auth/plans", { host: "localhost:5173" });
    expect(publicPlansRes.status).toBe(200);
    expect(publicPlansRes.json?.success).toBe(true);
    const planCodes = (publicPlansRes.json?.data || []).map((p: any) => p.code);
    expect(planCodes).toContain("TRIAL_3D");
    expect(planCodes).toContain("STARTER_MONTHLY");
    expect(planCodes).toContain("GROWTH_MONTHLY");
    expect(planCodes).toContain("PRO_MONTHLY");

    const reservedRes = await callApi("/api/auth/register-tenant", {
      method: "POST",
      host: "localhost:5173",
      body: {
        pharmacyName: "Apotek Terlarang",
        subdomain: "www",
        ownerName: "Owner Test",
        ownerEmail: `reserved-${SUFFIX}@apoteku.test`,
        ownerUsername: `resv_${SUFFIX}`,
        ownerPassword: "Password123!"
      }
    });
    expect(reservedRes.status).toBe(400);

    const regSubdomain = `reg-${SUFFIX}`.toLowerCase();
    const regEmail = `owner-reg-${SUFFIX}@apoteku.test`;
    const regRes = await callApi("/api/auth/register-tenant", {
      method: "POST",
      host: "localhost:5173",
      body: {
        pharmacyName: `Apotek Daftar ${SUFFIX}`,
        subdomain: regSubdomain,
        planCode: "GROWTH_MONTHLY",
        ownerName: "Owner Daftar Mandiri",
        ownerEmail: regEmail,
        ownerUsername: `ownreg_${SUFFIX}`,
        ownerPassword: "Password123!"
      }
    });
    expect(regRes.status).toBe(200);
    expect(regRes.json?.success).toBe(true);
    const regTenantId = regRes.json?.data?.tenantId as string;
    const handoffCode = regRes.json?.data?.handoffCode as string;
    expect(regTenantId).toBeTruthy();
    expect(handoffCode).toBeTruthy();

    try {
      const handoffRes = await callApi("/api/auth/handoff", {
        method: "POST",
        host: `${regSubdomain}.localhost:5173`,
        body: { code: handoffCode }
      });
      expect(handoffRes.status).toBe(200);
      const regOwnerId = handoffRes.json?.data?.user?.id as string;

      // 1. Selama trial 3 hari aktif -> akses operasional /api/products diizinkan
      const activeTrialOp = await callApi("/api/products", {
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId
      });
      expect(activeTrialOp.status).toBe(200);

      // 2. Klik upgrade Growth 2x -> invoice UNPAID tidak terduplikasi (idempoten)
      const growthPlan = (publicPlansRes.json?.data || []).find((p: any) => p.code === "GROWTH_MONTHLY");
      const upg1 = await callApi("/api/console/billing/upgrade", {
        method: "POST",
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId,
        body: { planId: growthPlan.id, paymentMethod: "QRIS" }
      });
      const upg2 = await callApi("/api/console/billing/upgrade", {
        method: "POST",
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId,
        body: { planId: growthPlan.id, paymentMethod: "QRIS" }
      });
      expect(upg1.status).toBe(200);
      expect(upg2.status).toBe(200);
      expect(upg2.json?.data?.reusedExistingInvoice).toBe(true);
      expect(upg2.json?.data?.invoice?.id).toBe(upg1.json?.data?.invoice?.id);

      // 3. Submit payment saat masih TRIAL aktif -> akses toko tetap jalan hingga trial habis
      const submitPay = await callApi(`/api/console/billing/invoices/${upg1.json.data.invoice.id}/submit-payment`, {
        method: "POST",
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId,
        body: { paymentMethod: "QRIS" }
      });
      expect(submitPay.status).toBe(200);
      expect(submitPay.json?.data?.status).toBe("PENDING_VERIFICATION");

      // 3b. OWNER mencoba self-verify invoice meskipun memalsukan header x-user-role: SUPERADMIN -> WAJIB 403
      const spoofVerify = await callApi(`/api/console/billing/invoices/${upg1.json.data.invoice.id}/verify`, {
        method: "POST",
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        userRole: "SUPERADMIN",
        tenantId: regTenantId
      });
      expect(spoofVerify.status).toBe(403);
      expect(spoofVerify.json?.success).toBe(false);

      // 3c. GET /api/branches mengembalikan locations & shifts (bukan shadowed) serta hanya cabang tenant sendiri
      const branchesRes = await callApi("/api/branches", {
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId
      });
      expect(branchesRes.status).toBe(200);
      expect(Array.isArray(branchesRes.json?.data)).toBe(true);
      expect(branchesRes.json.data.length).toBe(1);
      expect(Array.isArray(branchesRes.json.data[0].locations)).toBe(true);
      expect(Array.isArray(branchesRes.json.data[0].shifts)).toBe(true);

      // 4. Simulasi lewat 3 hari (currentPeriodEnd mundur ke masa lalu) -> langsung blokir 403 TENANT_TRIAL_EXPIRED
      await db
        .update(schema.tenantSubscriptions)
        .set({ currentPeriodEnd: new Date(Date.now() - 60_000) })
        .where(eq(schema.tenantSubscriptions.tenantId, regTenantId));
      invalidateTenantStatusCache(regTenantId);

      const expiredOp = await callApi("/api/products", {
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId
      });
      expect(expiredOp.status).toBe(403);
      expect(expiredOp.json?.error).toBe("TENANT_TRIAL_EXPIRED");

      // /api/console/billing/overview tetap dapat diakses agar Owner bisa menyelesaikan pembayaran
      const billingWhenExpired = await callApi("/api/console/billing/overview", {
        host: `${regSubdomain}.localhost:5173`,
        userId: regOwnerId,
        tenantId: regTenantId
      });
      expect(billingWhenExpired.status).toBe(200);
    } finally {
      await db.delete(schema.platformAuditLogs).where(eq(schema.platformAuditLogs.targetTenantId, regTenantId));
      await db.delete(schema.billingInvoices).where(eq(schema.billingInvoices.tenantId, regTenantId));
      await db.delete(schema.tenantSubscriptions).where(eq(schema.tenantSubscriptions.tenantId, regTenantId));
      await db.delete(schema.inventoryLocations).where(eq(schema.inventoryLocations.tenantId, regTenantId));
      await db.delete(schema.users).where(eq(schema.users.tenantId, regTenantId));
      await db.delete(schema.branches).where(eq(schema.branches.tenantId, regTenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, regTenantId));
    }
  });
});
