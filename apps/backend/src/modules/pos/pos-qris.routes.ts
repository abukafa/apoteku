import { Elysia, t } from "elysia";
import { db } from "@apoteku/db";
import {
  generateDynamicQris,
  getPaymentChannelMeta,
  normalizeMidtransGrossAmount,
  type PaymentChannelCode,
  type PaymentInstructions
} from "@apoteku/core";
import { requireTenantId, resolveBranchInTenant } from "../auth/tenant-scope.js";
import {
  createMidtransDirectCharge,
  fetchMidtransTransactionStatus,
  getMidtransGatewayStatus,
  getPosQrisSession,
  savePosQrisSession,
  updatePosQrisSessionStatus,
  type PosQrisSession
} from "../payments/midtrans-qris.service.js";
import { getQrisBillingConfig } from "../console/console-billing-qris.service.js";

const PosChargeBodySchema = t.Object({
  branchId: t.Optional(t.String()),
  orderId: t.Optional(t.String()),
  channel: t.Optional(t.String()),
  callbackUrl: t.Optional(t.String()),
  amount: t.Number({ minimum: 1 }),
  customerName: t.Optional(t.String()),
  items: t.Optional(
    t.Array(
      t.Object({
        id: t.String(),
        name: t.String(),
        price: t.Number(),
        quantity: t.Number()
      })
    )
  )
});

async function handlePosDigitalCharge(
  tenant: any,
  body: typeof PosChargeBodySchema.static,
  set: any
) {
  try {
    const tenantId = requireTenantId(tenant?.tenantId, "POS digital payment charge");
    const branch = await resolveBranchInTenant(
      db,
      tenantId,
      body.branchId || tenant?.branchId,
      tenant?.assignedBranchId
    );

    const meta = getPaymentChannelMeta(body.channel || "QRIS");
    if (!meta.supportsPos || meta.gateway !== "MIDTRANS") {
      throw new Error(`Channel ${meta.shortLabel} tidak tersedia untuk pembayaran digital POS.`);
    }

    const amount = normalizeMidtransGrossAmount(body.amount);
    const orderId =
      body.orderId?.trim() ||
      `POS-${meta.orderSuffix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const existing = getPosQrisSession(orderId);
    if (
      existing &&
      existing.tenantId === tenantId &&
      existing.amount === amount &&
      (existing.channel || "QRIS") === meta.code &&
      existing.normalizedStatus === "PENDING" &&
      new Date(existing.expiresAt).getTime() > Date.now() + 30_000
    ) {
      return {
        success: true,
        data: {
          ...existing,
          reused: true
        }
      };
    }

    const gw = getMidtransGatewayStatus();
    if (gw.configured) {
      try {
        const instructions = await createMidtransDirectCharge({
          channel: meta.code,
          orderId,
          grossAmount: amount,
          callbackUrl: body.callbackUrl,
          expiresInMinutes: meta.category === "VIRTUAL_ACCOUNT" ? 24 * 60 : 15,
          itemName: `POS ${branch.name || "Apoteku"}`,
          itemDetails: body.items,
          customerDetails: body.customerName ? { first_name: body.customerName } : undefined
        });

        const session: PosQrisSession = {
          orderId: instructions.orderId,
          tenantId,
          branchId: branch.id,
          channel: meta.code,
          amount: instructions.grossAmount,
          provider: "MIDTRANS",
          mode: instructions.mode,
          transactionId: instructions.transactionId || null,
          qrString: instructions.qrString || null,
          qrImageUrl: instructions.qrImageUrl || null,
          deeplinkUrl: instructions.deeplinkUrl || null,
          bankName: instructions.bankName || null,
          vaNumber: instructions.vaNumber || null,
          billerCode: instructions.billerCode || null,
          billKey: instructions.billKey || null,
          instructions,
          transactionStatus: instructions.transactionStatus || "pending",
          normalizedStatus: instructions.normalizedStatus || "PENDING",
          expiresAt: instructions.expiresAt || new Date(Date.now() + 15 * 60_000).toISOString(),
          paidAt: null,
          createdAt: new Date().toISOString()
        };
        savePosQrisSession(session);

        return {
          success: true,
          data: session
        };
      } catch (err: any) {
        const fallbackSession = await createFallbackSession({
          orderId,
          tenantId,
          branchId: branch.id,
          channel: meta.code,
          amount,
          mode: gw.mode,
          warning: err?.message || `Gateway Midtrans (${meta.shortLabel}) tidak terjangkau, memakai simulasi lokal.`
        });
        savePosQrisSession(fallbackSession);
        return {
          success: true,
          data: fallbackSession
        };
      }
    }

    const fallbackSession = await createFallbackSession({
      orderId,
      tenantId,
      branchId: branch.id,
      channel: meta.code,
      amount,
      mode: gw.mode
    });
    savePosQrisSession(fallbackSession);
    return { success: true, data: fallbackSession };
  } catch (err: any) {
    set.status = err?.status || 400;
    return { success: false, error: err?.message || "Gagal membuat pembayaran digital POS." };
  }
}

async function handlePosDigitalStatus(tenant: any, orderIdParam: string, set: any) {
  try {
    const tenantId = requireTenantId(tenant?.tenantId, "POS digital payment status");
    const orderId = String(orderIdParam || "").trim();
    if (!orderId.startsWith("POS-")) {
      set.status = 400;
      return { success: false, error: "Order ID pembayaran POS tidak valid." };
    }

    const session = getPosQrisSession(orderId);
    if (!session) {
      set.status = 404;
      return { success: false, error: "Sesi pembayaran POS tidak ditemukan atau sudah kadaluarsa." };
    }

    if (session.tenantId !== tenantId) {
      set.status = 403;
      return { success: false, error: "FORBIDDEN_TENANT_SCOPE" };
    }

    if (session.normalizedStatus === "PAID") {
      return {
        success: true,
        data: {
          orderId,
          channel: session.channel || "QRIS",
          provider: session.provider,
          mode: session.mode,
          status: "PAID",
          paid: true,
          transactionStatus: session.transactionStatus,
          transactionId: session.transactionId,
          paidAt: session.paidAt
        }
      };
    }

    const gw = getMidtransGatewayStatus();
    if (gw.configured && session.provider !== "SIMULATION") {
      const res = await fetchMidtransTransactionStatus(orderId);
      updatePosQrisSessionStatus(orderId, res.normalizedStatus, res.transactionStatus, res.transactionId);

      return {
        success: true,
        data: {
          orderId,
          channel: session.channel || "QRIS",
          provider: "MIDTRANS",
          mode: res.mode,
          status: res.normalizedStatus,
          paid: res.normalizedStatus === "PAID",
          transactionStatus: res.transactionStatus,
          transactionId: res.transactionId,
          paidAt: res.settlementTime
        }
      };
    }

    return {
      success: true,
      data: {
        orderId,
        channel: session.channel || "QRIS",
        provider: session.provider || "SIMULATION",
        mode: gw.mode,
        status: session.normalizedStatus || "PENDING",
        paid: false,
        transactionStatus: session.transactionStatus || "pending",
        transactionId: session.transactionId || null,
        paidAt: session.paidAt || null
      }
    };
  } catch (err: any) {
    set.status = err?.status || 400;
    return { success: false, error: err?.message || "Gagal memeriksa status pembayaran POS." };
  }
}

export const posQrisRoutes = new Elysia({ prefix: "/api/pos/qris" })
  .post("/charge", ({ tenant, body, set }: any) => handlePosDigitalCharge(tenant, body, set), {
    body: PosChargeBodySchema,
    detail: { tags: ["POS"], summary: "Generate QRIS Dinamis POS" }
  })
  .get("/:orderId/status", ({ tenant, params, set }: any) => handlePosDigitalStatus(tenant, params.orderId, set), {
    detail: { tags: ["POS"], summary: "Cek Status QRIS POS" }
  });

export const posPaymentsRoutes = new Elysia({ prefix: "/api/pos/payments" })
  .post("/charge", ({ tenant, body, set }: any) => handlePosDigitalCharge(tenant, body, set), {
    body: PosChargeBodySchema,
    detail: { tags: ["POS"], summary: "Generate Pembayaran Digital Multi-Channel POS (QRIS / E-Wallet / VA)" }
  })
  .get("/:orderId/status", ({ tenant, params, set }: any) => handlePosDigitalStatus(tenant, params.orderId, set), {
    detail: { tags: ["POS"], summary: "Cek Status Pembayaran Digital POS" }
  });

async function createFallbackSession(params: {
  orderId: string;
  tenantId: string;
  branchId: string;
  channel: PaymentChannelCode;
  amount: number;
  mode: PosQrisSession["mode"];
  warning?: string;
}): Promise<PosQrisSession & { warning?: string }> {
  const qrString = params.channel === "QRIS" ? await buildFallbackPosQrString(params.orderId, params.amount) : null;
  const vaDummy =
    params.channel.startsWith("VA_") ? `9880${Math.floor(10000000 + Math.random() * 89999999)}` : null;
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  const instructions: PaymentInstructions = {
    channel: params.channel,
    provider: "SIMULATION",
    mode: params.mode,
    orderId: params.orderId,
    grossAmount: params.amount,
    expiresAt,
    qrString,
    vaNumber: vaDummy,
    bankName: params.channel.startsWith("VA_") ? params.channel.replace("VA_", "") : null,
    warning: params.warning || null
  };
  return {
    orderId: params.orderId,
    tenantId: params.tenantId,
    branchId: params.branchId,
    channel: params.channel,
    amount: params.amount,
    provider: "SIMULATION",
    mode: params.mode,
    transactionId: null,
    qrString,
    qrImageUrl: null,
    deeplinkUrl: null,
    bankName: instructions.bankName || null,
    vaNumber: vaDummy,
    billerCode: params.channel === "VA_MANDIRI" ? "70012" : null,
    billKey: params.channel === "VA_MANDIRI" ? String(Math.floor(1000000000 + Math.random() * 8999999999)) : null,
    instructions,
    transactionStatus: "pending_simulation",
    normalizedStatus: "PENDING",
    expiresAt,
    paidAt: null,
    createdAt: new Date().toISOString(),
    ...(params.warning ? { warning: params.warning } : {})
  };
}

async function buildFallbackPosQrString(orderId: string, amount: number): Promise<string> {
  try {
    const cfg = await getQrisBillingConfig();
    if (cfg.staticQrisConfigured && cfg.qrisStaticPayload) {
      return generateDynamicQris(cfg.qrisStaticPayload, amount);
    }
  } catch {
    // Abaikan jika DB platform settings belum terisi
  }
  return `APOTEKU-POS|${orderId}|IDR${amount}`;
}
