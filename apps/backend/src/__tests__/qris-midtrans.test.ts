import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { computeMidtransSignature } from "@apoteku/core";
import { db, schema } from "@apoteku/db";
import { eq, inArray } from "drizzle-orm";
import {
  createMidtransQrisCharge,
  fetchMidtransTransactionStatus
} from "../modules/payments/midtrans-qris.service.js";
import { invalidateTenantStatusCache } from "../middleware/tenant.js";

let app: any;
let originalServerKey: string | undefined;
let originalIsProd: string | undefined;
let originalFetch: typeof fetch;

const SUFFIX = `${Date.now().toString(36)}`;
const TEST_SANDBOX_KEY = "SB-Mid-server-UNITTESTSANDBOX123456";

const TENANT_A_ID = crypto.randomUUID();
const TENANT_B_ID = crypto.randomUUID();
const BRANCH_A_ID = crypto.randomUUID();
const BRANCH_B_ID = crypto.randomUUID();
const OWNER_A_ID = crypto.randomUUID();
const CASHIER_A_ID = crypto.randomUUID();
const INVENTORY_A_ID = crypto.randomUUID();
const OWNER_B_ID = crypto.randomUUID();
const TRIAL_PLAN_ID = crypto.randomUUID();
const PAID_PLAN_ID = crypto.randomUUID();

const SUB_A = `qris-a-${SUFFIX}`;
const SUB_B = `qris-b-${SUFFIX}`;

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
    "x-tenant-host": options.host || `${SUB_A}.localhost:5173`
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
  originalServerKey = process.env.MIDTRANS_SERVER_KEY;
  originalIsProd = process.env.MIDTRANS_IS_PRODUCTION;
  originalFetch = globalThis.fetch;

  process.env.MIDTRANS_SERVER_KEY = TEST_SANDBOX_KEY;
  process.env.MIDTRANS_IS_PRODUCTION = "false";

  const mod = await import("../index.js");
  app = mod.app;

  await db.insert(schema.subscriptionPlans).values([
    {
      id: TRIAL_PLAN_ID,
      code: `TEST_TRIAL_${SUFFIX.toUpperCase()}`,
      name: "Test Trial",
      billingCycle: "TRIAL",
      pricingModel: "FLAT",
      price: "0",
      maxBranches: 1,
      maxUsers: 3,
      userQuotaPerBranch: 0,
      trialDays: 3,
      isActive: true
    },
    {
      id: PAID_PLAN_ID,
      code: `TEST_STARTER_${SUFFIX.toUpperCase()}`,
      name: "Test Starter",
      billingCycle: "MONTHLY",
      pricingModel: "FLAT",
      price: "250000",
      maxBranches: 1,
      maxUsers: 3,
      userQuotaPerBranch: 0,
      trialDays: 0,
      isActive: true
    }
  ]);

  await db.insert(schema.tenants).values([
    {
      id: TENANT_A_ID,
      code: `QA-${SUFFIX}`.toUpperCase(),
      subdomain: SUB_A,
      name: `Apotek QRIS A ${SUFFIX}`,
      email: `owner-a-${SUFFIX}@apoteku.test`,
      isActive: true
    },
    {
      id: TENANT_B_ID,
      code: `QB-${SUFFIX}`.toUpperCase(),
      subdomain: SUB_B,
      name: `Apotek QRIS B ${SUFFIX}`,
      email: `owner-b-${SUFFIX}@apoteku.test`,
      isActive: true
    }
  ]);

  await db.insert(schema.tenantSubscriptions).values([
    {
      tenantId: TENANT_A_ID,
      planId: TRIAL_PLAN_ID,
      status: "TRIAL",
      maxBranches: 1,
      maxUsers: 3,
      currentPeriodEnd: new Date(Date.now() + 3 * 86400_000)
    },
    {
      tenantId: TENANT_B_ID,
      planId: TRIAL_PLAN_ID,
      status: "TRIAL",
      maxBranches: 1,
      maxUsers: 3,
      currentPeriodEnd: new Date(Date.now() + 3 * 86400_000)
    }
  ]);

  await db.insert(schema.branches).values([
    {
      id: BRANCH_A_ID,
      tenantId: TENANT_A_ID,
      code: `BA-${SUFFIX}`.toUpperCase(),
      name: "Cabang QRIS A"
    },
    {
      id: BRANCH_B_ID,
      tenantId: TENANT_B_ID,
      code: `BB-${SUFFIX}`.toUpperCase(),
      name: "Cabang QRIS B"
    }
  ]);

  const testUsers: Array<typeof schema.users.$inferInsert> = [
    {
      id: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: null,
      username: `own_a_${SUFFIX}`,
      email: `owner-a-${SUFFIX}@apoteku.test`,
      passwordHash: "hash",
      fullName: "Owner A",
      role: "OWNER",
      isActive: true
    },
    {
      id: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      username: `cas_a_${SUFFIX}`,
      email: `cashier-a-${SUFFIX}@apoteku.test`,
      passwordHash: "hash",
      fullName: "Kasir A",
      role: "CASHIER",
      isActive: true
    },
    {
      id: INVENTORY_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      username: `inv_a_${SUFFIX}`,
      email: `inv-a-${SUFFIX}@apoteku.test`,
      passwordHash: "hash",
      fullName: "Gudang A",
      role: "INVENTORY",
      isActive: true
    },
    {
      id: OWNER_B_ID,
      tenantId: TENANT_B_ID,
      branchId: null,
      username: `own_b_${SUFFIX}`,
      email: `owner-b-${SUFFIX}@apoteku.test`,
      passwordHash: "hash",
      fullName: "Owner B",
      role: "OWNER",
      isActive: true
    }
  ];
  await db.insert(schema.users).values(testUsers);

  invalidateTenantStatusCache(TENANT_A_ID);
  invalidateTenantStatusCache(TENANT_B_ID);
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  if (originalServerKey === undefined) delete process.env.MIDTRANS_SERVER_KEY;
  else process.env.MIDTRANS_SERVER_KEY = originalServerKey;

  if (originalIsProd === undefined) delete process.env.MIDTRANS_IS_PRODUCTION;
  else process.env.MIDTRANS_IS_PRODUCTION = originalIsProd;

  await db.delete(schema.platformAuditLogs).where(inArray(schema.platformAuditLogs.targetTenantId, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.billingInvoices).where(inArray(schema.billingInvoices.tenantId, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.tenantSubscriptions).where(inArray(schema.tenantSubscriptions.tenantId, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.users).where(inArray(schema.users.tenantId, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.branches).where(inArray(schema.branches.tenantId, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.tenants).where(inArray(schema.tenants.id, [TENANT_A_ID, TENANT_B_ID]));
  await db.delete(schema.subscriptionPlans).where(inArray(schema.subscriptionPlans.id, [TRIAL_PLAN_ID, PAID_PLAN_ID]));
});

describe("Midtrans QRIS Service & End-to-End Integration", () => {
  it("calls Midtrans Sandbox /v2/charge and /v2/{orderId}/status with proper Basic Auth", async () => {
    let seenAuth = "";
    let seenUrl = "";
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(input);
      seenAuth = String((init?.headers as Record<string, string>)?.Authorization || "");
      if (seenUrl.endsWith("/charge")) {
        return new Response(
          JSON.stringify({
            status_code: "201",
            status_message: "QRIS transaction is created",
            transaction_id: "mid-tx-001",
            order_id: "POS-UNIT-01",
            gross_amount: "45000.00",
            transaction_status: "pending",
            qr_string: "00020101021226620014ID.CO.QRIS.WWW",
            actions: [
              { name: "generate-qr-code", method: "GET", url: "https://api.sandbox.midtrans.com/v2/qris/mid-tx-001/qr-code" },
              { name: "generate-qr-code-v2", method: "GET", url: "https://merchants-app.sbx.midtrans.com/v4/qris/gopay/abc/qr-code" }
            ]
          }),
          { status: 201 }
        );
      }
      return new Response(
        JSON.stringify({
          status_code: "200",
          transaction_id: "mid-tx-001",
          order_id: "POS-UNIT-01",
          transaction_status: "settlement",
          fraud_status: "accept",
          settlement_time: "2026-12-22 12:00:00"
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const charge = await createMidtransQrisCharge(
      { orderId: "POS-UNIT-01", grossAmount: 45000 },
      mockFetch
    );
    expect(seenUrl).toBe("https://api.sandbox.midtrans.com/v2/charge");
    expect(seenAuth).toBe(`Basic ${Buffer.from(`${TEST_SANDBOX_KEY}:`).toString("base64")}`);
    expect(charge.transactionId).toBe("mid-tx-001");
    expect(charge.qrImageUrl).toBe("https://api.sandbox.midtrans.com/v2/qris/mid-tx-001/qr-code");
    expect(charge.qrString).toContain("ID.CO.QRIS.WWW");
    expect(charge.normalizedStatus).toBe("PENDING");

    const status = await fetchMidtransTransactionStatus("POS-UNIT-01", mockFetch);
    expect(status.normalizedStatus).toBe("PAID");
    expect(status.transactionStatus).toBe("settlement");
  });

  it("enforces POS QRIS RBAC, tenant isolation, and Midtrans webhook settlement", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("api.sandbox.midtrans.com/v2/charge")) {
        return new Response(
          JSON.stringify({
            status_code: "201",
            transaction_id: "mid-pos-123",
            order_id: "POS-E2E-001",
            transaction_status: "pending",
            qr_string: "000201010212MOCKPOSQR",
            actions: [{ name: "generate-qr-code-v2", url: "https://api.sandbox.midtrans.com/v2/qris/pos.png" }]
          }),
          { status: 201 }
        );
      }
      if (url.includes("/status")) {
        return new Response(
          JSON.stringify({
            status_code: "200",
            transaction_id: "mid-pos-123",
            transaction_status: "pending"
          }),
          { status: 200 }
        );
      }
      return originalFetch(input as any);
    }) as typeof fetch;

    // INVENTORY tidak boleh akses endpoint POS QRIS
    const forbidden = await callApi("/api/pos/qris/charge", {
      method: "POST",
      userId: INVENTORY_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      body: { branchId: BRANCH_A_ID, amount: 25000 }
    });
    expect(forbidden.status).toBe(403);

    // CASHIER membuat QRIS POS sukses
    const charged = await callApi("/api/pos/qris/charge", {
      method: "POST",
      userId: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      body: { branchId: BRANCH_A_ID, orderId: "POS-E2E-001", amount: 25000 }
    });
    expect(charged.status).toBe(200);
    expect(charged.json.success).toBe(true);
    expect(charged.json.data.provider).toBe("MIDTRANS");
    expect(charged.json.data.qrString).toBe("000201010212MOCKPOSQR");

    // Cross-order probing terhadap order bukan POS wajib ditolak 400
    const badOrderProbe = await callApi("/api/pos/qris/INV-UPG-999/status", {
      method: "GET",
      userId: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID
    });
    expect(badOrderProbe.status).toBe(400);

    // Tenant B tidak boleh mengintip status QRIS POS milik Tenant A
    const crossTenant = await callApi("/api/pos/qris/POS-E2E-001/status", {
      method: "GET",
      host: `${SUB_B}.localhost:5173`,
      userId: OWNER_B_ID,
      tenantId: TENANT_B_ID,
      branchId: BRANCH_B_ID
    });
    expect(crossTenant.status).toBe(403);

    // Simulasi webhook settlement dari Midtrans untuk orderId POS-E2E-001
    const sig = await computeMidtransSignature("POS-E2E-001", "200", "25000.00", TEST_SANDBOX_KEY);
    const wh = await callApi("/api/console/billing/webhook/midtrans", {
      method: "POST",
      body: {
        order_id: "POS-E2E-001",
        status_code: "200",
        gross_amount: "25000.00",
        transaction_status: "settlement",
        transaction_id: "mid-pos-123",
        signature_key: sig
      }
    });
    expect(wh.status).toBe(200);
    expect(wh.json.scope).toBe("POS_PAYMENT");
    expect(wh.json.normalizedStatus).toBe("PAID");

    const posStatus = await callApi("/api/pos/qris/POS-E2E-001/status", {
      method: "GET",
      userId: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID
    });
    expect(posStatus.status).toBe(200);
    expect(posStatus.json.data.paid).toBe(true);
    expect(posStatus.json.data.status).toBe("PAID");
  });

  it("issues Midtrans QRIS invoice on upgrade, rejects tampered webhook, and activates plan on valid webhook", async () => {
    let statusPollState = "pending";
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.sandbox.midtrans.com/v2/charge")) {
        const parsed = JSON.parse(String(init?.body || "{}"));
        return new Response(
          JSON.stringify({
            status_code: "201",
            transaction_id: "mid-inv-999",
            order_id: parsed.transaction_details.order_id,
            transaction_status: "pending",
            qr_string: `000201010212INV:${parsed.transaction_details.order_id}`,
            actions: [{ name: "generate-qr-code", url: "https://api.sandbox.midtrans.com/v2/qris/inv.png" }]
          }),
          { status: 201 }
        );
      }
      if (url.includes("/status")) {
        return new Response(
          JSON.stringify({
            status_code: "200",
            transaction_id: "mid-inv-999",
            transaction_status: statusPollState
          }),
          { status: 200 }
        );
      }
      return originalFetch(input as any);
    }) as typeof fetch;

    // Owner request upgrade ke plan berbayar
    const upg = await callApi("/api/console/billing/upgrade", {
      method: "POST",
      userId: OWNER_A_ID,
      tenantId: TENANT_A_ID,
      body: { planId: PAID_PLAN_ID, paymentMethod: "QRIS" }
    });
    expect(upg.json).toMatchObject({ success: true });
    expect(upg.status).toBe(200);
    expect(upg.json.success).toBe(true);
    expect(upg.json.data.gatewayProvider).toBe("MIDTRANS");
    expect(upg.json.data.gatewayMode).toBe("SANDBOX");
    expect(upg.json.data.dynamicQris).toContain("INV-UPG-");

    const invoiceId = upg.json.data.invoice.id;
    const invoiceNo = upg.json.data.invoice.invoiceNo;

    // Tenant B tidak boleh cek status invoice Tenant A
    const crossInvStatus = await callApi(`/api/console/billing/invoices/${invoiceId}/status`, {
      method: "GET",
      host: `${SUB_B}.localhost:5173`,
      userId: OWNER_B_ID,
      tenantId: TENANT_B_ID
    });
    expect(crossInvStatus.status).toBe(403);

    // Webhook dengan signature palsu wajib ditolak 401
    const badWebhook = await callApi("/api/console/billing/webhook/midtrans", {
      method: "POST",
      body: {
        order_id: invoiceNo,
        status_code: "200",
        gross_amount: "250000.00",
        transaction_status: "settlement",
        signature_key: "deadbeef"
      }
    });
    expect(badWebhook.status).toBe(401);

    // Webhook valid dari Midtrans harus melunaskan invoice + mengaktifkan plan baru
    const validSig = await computeMidtransSignature(invoiceNo, "200", "250000.00", TEST_SANDBOX_KEY);
    const goodWebhook = await callApi("/api/console/billing/webhook/midtrans", {
      method: "POST",
      body: {
        order_id: invoiceNo,
        status_code: "200",
        gross_amount: "250000.00",
        transaction_status: "settlement",
        transaction_id: "mid-inv-999",
        signature_key: validSig
      }
    });
    expect(goodWebhook.status).toBe(200);
    expect(goodWebhook.json.scope).toBe("BILLING_INVOICE");
    expect(goodWebhook.json.normalizedStatus).toBe("PAID");

    const [invRow] = await db
      .select()
      .from(schema.billingInvoices)
      .where(eq(schema.billingInvoices.id, invoiceId))
      .limit(1);
    expect(invRow.status).toBe("PAID");
    expect(invRow.gatewayProvider).toBe("MIDTRANS");
    expect(invRow.gatewayTransactionId).toBe("mid-inv-999");

    const [subRow] = await db
      .select()
      .from(schema.tenantSubscriptions)
      .where(eq(schema.tenantSubscriptions.tenantId, TENANT_A_ID))
      .limit(1);
    expect(subRow.planId).toBe(PAID_PLAN_ID);
    expect(subRow.status).toBe("ACTIVE");

    // Polling status endpoint tetap aman & idempotent setelah PAID
    statusPollState = "settlement";
    const pollAfterPaid = await callApi(`/api/console/billing/invoices/${invoiceId}/status`, {
      method: "GET",
      userId: OWNER_A_ID,
      tenantId: TENANT_A_ID
    });
    expect(pollAfterPaid.status).toBe(200);
    expect(pollAfterPaid.json.data.paid).toBe(true);
  });

  it("supports switching billing payment channels (VA BCA -> Mandiri Bill) and POS E-Wallet/VA webhooks", async () => {
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.sandbox.midtrans.com/v2/charge")) {
        const parsed = JSON.parse(String(init?.body || "{}"));
        const orderId = parsed.transaction_details.order_id;
        if (parsed.payment_type === "bank_transfer") {
          return new Response(
            JSON.stringify({
              status_code: "201",
              transaction_id: `tx-va-${orderId}`,
              order_id: orderId,
              transaction_status: "pending",
              va_numbers: [{ bank: parsed.bank_transfer.bank, va_number: "9880011223344" }]
            }),
            { status: 201 }
          );
        }
        if (parsed.payment_type === "echannel") {
          return new Response(
            JSON.stringify({
              status_code: "201",
              transaction_id: `tx-mdr-${orderId}`,
              order_id: orderId,
              transaction_status: "pending",
              biller_code: "70012",
              bill_key: "4455667788"
            }),
            { status: 201 }
          );
        }
        if (parsed.payment_type === "gopay") {
          return new Response(
            JSON.stringify({
              status_code: "201",
              transaction_id: `tx-gpy-${orderId}`,
              order_id: orderId,
              transaction_status: "pending",
              actions: [
                { name: "generate-qr-code", url: "https://api.sandbox.midtrans.com/v2/gopay/qr" },
                { name: "deeplink-redirect", url: "https://simulator.sandbox.midtrans.com/gopay/deeplink" }
              ]
            }),
            { status: 201 }
          );
        }
      }
      return originalFetch(input as any);
    }) as typeof fetch;

    // 1. Tenant B upgrade langsung pakai VA_BCA
    const upgB = await callApi("/api/console/billing/upgrade", {
      method: "POST",
      host: `${SUB_B}.localhost:5173`,
      userId: OWNER_B_ID,
      tenantId: TENANT_B_ID,
      body: { planId: PAID_PLAN_ID, paymentChannel: "VA_BCA" }
    });
    expect(upgB.status).toBe(200);
    expect(upgB.json.data.paymentChannel).toBe("VA_BCA");
    expect(upgB.json.data.paymentInstructions.vaNumber).toBe("9880011223344");

    const invIdB = upgB.json.data.invoice.id;

    // 2. Tenant B ganti channel ke VA_MANDIRI pada invoice yang sama -> tidak buat invoice baru
    const switched = await callApi(`/api/console/billing/invoices/${invIdB}/channel`, {
      method: "POST",
      host: `${SUB_B}.localhost:5173`,
      userId: OWNER_B_ID,
      tenantId: TENANT_B_ID,
      body: { channel: "VA_MANDIRI" }
    });
    expect(switched.status).toBe(200);
    expect(switched.json.data.paymentChannel).toBe("VA_MANDIRI");
    expect(switched.json.data.paymentInstructions.billerCode).toBe("70012");
    expect(switched.json.data.paymentInstructions.billKey).toBe("4455667788");

    const switchedOrderId = switched.json.data.paymentInstructions.orderId;
    expect(switchedOrderId).toContain("-MDR-");

    // 3. Webhook settlement menggunakan switchedOrderId tetap melunaskan invoice Tenant B
    const sigB = await computeMidtransSignature(switchedOrderId, "200", "250000.00", TEST_SANDBOX_KEY);
    const whB = await callApi("/api/console/billing/webhook/midtrans", {
      method: "POST",
      body: {
        order_id: switchedOrderId,
        status_code: "200",
        gross_amount: "250000.00",
        transaction_status: "settlement",
        transaction_id: `tx-mdr-${switchedOrderId}`,
        signature_key: sigB
      }
    });
    expect(whB.status).toBe(200);
    expect(whB.json.scope).toBe("BILLING_INVOICE");
    expect(whB.json.normalizedStatus).toBe("PAID");

    const [invRowB] = await db
      .select()
      .from(schema.billingInvoices)
      .where(eq(schema.billingInvoices.id, invIdB))
      .limit(1);
    expect(invRowB.status).toBe("PAID");
    expect(invRowB.paymentChannel).toBe("VA_MANDIRI");

    // 4. POS /api/pos/payments/charge untuk GOPAY
    const posGopay = await callApi("/api/pos/payments/charge", {
      method: "POST",
      userId: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID,
      body: { branchId: BRANCH_A_ID, channel: "GOPAY", amount: 55000 }
    });
    expect(posGopay.status).toBe(200);
    expect(posGopay.json.data.channel).toBe("GOPAY");
    expect(posGopay.json.data.deeplinkUrl).toContain("deeplink");
    const posOrderId = posGopay.json.data.orderId;

    const sigPos = await computeMidtransSignature(posOrderId, "200", "55000.00", TEST_SANDBOX_KEY);
    await callApi("/api/console/billing/webhook/midtrans", {
      method: "POST",
      body: {
        order_id: posOrderId,
        status_code: "200",
        gross_amount: "55000.00",
        transaction_status: "settlement",
        signature_key: sigPos
      }
    });

    const posGopayStatus = await callApi(`/api/pos/payments/${posOrderId}/status`, {
      method: "GET",
      userId: CASHIER_A_ID,
      tenantId: TENANT_A_ID,
      branchId: BRANCH_A_ID
    });
    expect(posGopayStatus.status).toBe(200);
    expect(posGopayStatus.json.data.paid).toBe(true);
  });

  it("handles proration upgrade, scheduled downgrade, and cancel-downgrade without double billing", async () => {
    const GROWTH_PLAN_ID = crypto.randomUUID();
    const PRO_PLAN_ID = crypto.randomUUID();

    await db.insert(schema.subscriptionPlans).values([
      {
        id: GROWTH_PLAN_ID,
        code: `GROWTH_M_${SUFFIX.toUpperCase()}`,
        name: "Test Growth",
        billingCycle: "MONTHLY",
        pricingModel: "FLAT",
        price: "850000",
        maxBranches: 5,
        maxUsers: 15,
        userQuotaPerBranch: 0,
        trialDays: 0,
        isActive: true
      },
      {
        id: PRO_PLAN_ID,
        code: `PRO_M_${SUFFIX.toUpperCase()}`,
        name: "Test Pro",
        billingCycle: "MONTHLY",
        pricingModel: "PER_BRANCH",
        price: "150000",
        maxBranches: 0,
        maxUsers: 0,
        userQuotaPerBranch: 3,
        trialDays: 0,
        isActive: true
      }
    ]);

    try {
      const now = new Date();
      const fifteenDaysAgo = new Date(now.getTime() - 15 * 86400_000);
      const fifteenDaysLeft = new Date(now.getTime() + 15 * 86400_000);

      // Set Tenant A aktif di Growth sisa 15 hari (dari 30 hari -> proration ~50% = 425.000)
      await db
        .update(schema.tenantSubscriptions)
        .set({
          planId: GROWTH_PLAN_ID,
          status: "ACTIVE",
          maxBranches: 5,
          maxUsers: 15,
          currentPeriodStart: fifteenDaysAgo,
          currentPeriodEnd: fifteenDaysLeft,
          scheduledPlanId: null
        })
        .where(eq(schema.tenantSubscriptions.tenantId, TENANT_A_ID));

      // 1. Klik paket lebih rendah (PAID_PLAN_ID = STARTER) -> dijadwalkan akhir periode tanpa invoice
      const sched = await callApi("/api/console/billing/upgrade", {
        method: "POST",
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID,
        body: { planId: PAID_PLAN_ID }
      });
      expect(sched.status).toBe(200);
      expect(sched.json.data.scheduledDowngrade).toBe(true);
      expect(sched.json.data.invoice).toBeNull();

      // 2. Batalkan jadwal downgrade
      const cancelSched = await callApi("/api/console/billing/cancel-downgrade", {
        method: "POST",
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID,
        body: {}
      });
      expect(cancelSched.status).toBe(200);

      const [subAfterCancel] = await db
        .select()
        .from(schema.tenantSubscriptions)
        .where(eq(schema.tenantSubscriptions.tenantId, TENANT_A_ID))
        .limit(1);
      expect(subAfterCancel.scheduledPlanId).toBeNull();

      // 3. Klik paket lebih tinggi (Pro 150k/cabang = 150k < kredit 425k -> aktif langsung tanpa tagihan dobel!)
      const upgPro = await callApi("/api/console/billing/upgrade", {
        method: "POST",
        userId: OWNER_A_ID,
        tenantId: TENANT_A_ID,
        body: { planId: PRO_PLAN_ID }
      });
      expect(upgPro.status).toBe(200);
      expect(upgPro.json.data.activatedImmediately).toBe(true);
      expect(upgPro.json.data.prorationCredit).toBeGreaterThan(400000);
    } finally {
      await db
        .update(schema.tenantSubscriptions)
        .set({ planId: PAID_PLAN_ID, scheduledPlanId: null })
        .where(eq(schema.tenantSubscriptions.tenantId, TENANT_A_ID));
      await db.delete(schema.subscriptionPlans).where(inArray(schema.subscriptionPlans.id, [GROWTH_PLAN_ID, PRO_PLAN_ID]));
    }
  });
});
