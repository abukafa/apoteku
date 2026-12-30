import { db, schema } from "@apoteku/db";
import { eq, or, sql } from "drizzle-orm";
import { mapMidtransQrisStatus } from "@apoteku/core";
import { activatePaidBillingInvoice, type ConsoleActor } from "./console.service.js";
import { isSuperAdmin, resolveActorTenantId } from "./console-health.service.js";
import {
  fetchMidtransTransactionStatus,
  getMidtransGatewayStatus,
  updatePosQrisSessionStatus,
  verifyMidtransNotificationPayload
} from "../payments/midtrans-qris.service.js";

export async function syncBillingInvoiceQrisStatus(actor: ConsoleActor, invoiceId: string) {
  const [inv] = await db
    .select()
    .from(schema.billingInvoices)
    .where(eq(schema.billingInvoices.id, invoiceId))
    .limit(1);
  if (!inv) throw new Error("Invoice tidak ditemukan.");

  if (!isSuperAdmin(actor)) {
    const ownTenantId = await resolveActorTenantId(actor);
    if (ownTenantId !== inv.tenantId) throw new Error("FORBIDDEN_TENANT_SCOPE");
  }

  if (inv.status === "PAID") {
    return {
      invoiceId: inv.id,
      invoiceNo: inv.invoiceNo,
      status: "PAID",
      paid: true,
      paymentChannel: inv.paymentChannel || inv.paymentMethod,
      gatewayProvider: inv.gatewayProvider || "MANUAL",
      gatewayStatus: "settlement",
      paidAt: inv.paidAt
    };
  }

  const gw = getMidtransGatewayStatus();
  if (!gw.configured || inv.gatewayProvider !== "MIDTRANS") {
    return {
      invoiceId: inv.id,
      invoiceNo: inv.invoiceNo,
      status: inv.status,
      paid: false,
      paymentChannel: inv.paymentChannel || inv.paymentMethod,
      gatewayProvider: inv.gatewayProvider || "EMVCO",
      gatewayStatus: inv.status.toLowerCase(),
      paidAt: null
    };
  }

  const lookupOrderId = String((inv.paymentInstructions as any)?.orderId || inv.invoiceNo);
  const statusRes = await fetchMidtransTransactionStatus(lookupOrderId);
  if (statusRes.normalizedStatus === "PAID") {
    await activatePaidBillingInvoice(inv.id, {
      verifiedBy: actor.userId || null,
      actorRole: actor.role || "SYSTEM",
      auditAction: "MIDTRANS_STATUS_SYNC",
      metadata: {
        paymentChannel: inv.paymentChannel || inv.paymentMethod,
        gatewayOrderId: lookupOrderId,
        gatewayTransactionId: statusRes.transactionId,
        transactionStatus: statusRes.transactionStatus,
        settlementTime: statusRes.settlementTime
      }
    });
    return {
      invoiceId: inv.id,
      invoiceNo: inv.invoiceNo,
      status: "PAID",
      paid: true,
      paymentChannel: inv.paymentChannel || inv.paymentMethod,
      gatewayProvider: "MIDTRANS",
      gatewayStatus: statusRes.transactionStatus,
      paidAt: statusRes.settlementTime || new Date().toISOString()
    };
  }

  if (statusRes.normalizedStatus === "EXPIRED" && inv.status !== "EXPIRED") {
    await db
      .update(schema.billingInvoices)
      .set({ status: "EXPIRED" })
      .where(eq(schema.billingInvoices.id, inv.id));
    return {
      invoiceId: inv.id,
      invoiceNo: inv.invoiceNo,
      status: "EXPIRED",
      paid: false,
      paymentChannel: inv.paymentChannel || inv.paymentMethod,
      gatewayProvider: "MIDTRANS",
      gatewayStatus: statusRes.transactionStatus,
      paidAt: null
    };
  }

  return {
    invoiceId: inv.id,
    invoiceNo: inv.invoiceNo,
    status: inv.status,
    paid: false,
    paymentChannel: inv.paymentChannel || inv.paymentMethod,
    gatewayProvider: "MIDTRANS",
    gatewayStatus: statusRes.transactionStatus,
    paidAt: null
  };
}

export async function handleMidtransWebhook(payload: Record<string, unknown>) {
  const validSignature = await verifyMidtransNotificationPayload(payload);
  if (!validSignature) {
    throw new Error("INVALID_MIDTRANS_SIGNATURE");
  }

  const orderId = String(payload.order_id || "").trim();
  const transactionStatus = String(payload.transaction_status || "").trim();
  const fraudStatus = payload.fraud_status ? String(payload.fraud_status) : null;
  const transactionId = payload.transaction_id ? String(payload.transaction_id) : null;
  const normalized = mapMidtransQrisStatus(transactionStatus, fraudStatus);

  // Jika order berasal dari POS kasir (`POS-...`), sinkronkan cache sesi pembayaran POS
  if (orderId.startsWith("POS-")) {
    const updatedSession = updatePosQrisSessionStatus(orderId, normalized, transactionStatus, transactionId);
    return {
      received: true,
      scope: "POS_PAYMENT",
      orderId,
      normalizedStatus: normalized,
      transactionStatus,
      sessionFound: Boolean(updatedSession)
    };
  }

  const [inv] = await db
    .select()
    .from(schema.billingInvoices)
    .where(
      or(
        eq(schema.billingInvoices.invoiceNo, orderId),
        sql`${schema.billingInvoices.paymentInstructions}->>'orderId' = ${orderId}`
      )
    )
    .limit(1);

  if (!inv) {
    return {
      received: true,
      scope: "UNKNOWN_ORDER",
      orderId,
      normalizedStatus: normalized,
      transactionStatus
    };
  }

  if (normalized === "PAID") {
    await activatePaidBillingInvoice(inv.id, {
      verifiedBy: null,
      actorRole: "MIDTRANS_WEBHOOK",
      auditAction: "MIDTRANS_WEBHOOK_PAID",
      metadata: {
        orderId,
        paymentChannel: inv.paymentChannel || inv.paymentMethod,
        paymentType: payload.payment_type,
        transactionId,
        transactionStatus,
        grossAmount: payload.gross_amount
      }
    });
  } else if (normalized === "EXPIRED" && inv.status !== "PAID") {
    await db
      .update(schema.billingInvoices)
      .set({ status: "EXPIRED", gatewayProvider: "MIDTRANS", gatewayTransactionId: transactionId })
      .where(eq(schema.billingInvoices.id, inv.id));
  }

  return {
    received: true,
    scope: "BILLING_INVOICE",
    invoiceId: inv.id,
    orderId,
    paymentChannel: inv.paymentChannel || inv.paymentMethod,
    normalizedStatus: normalized,
    transactionStatus
  };
}
