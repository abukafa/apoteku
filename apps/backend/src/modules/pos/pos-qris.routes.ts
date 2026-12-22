import { Elysia, t } from "elysia";
import { db } from "@apoteku/db";
import { generateDynamicQris, normalizeMidtransGrossAmount } from "@apoteku/core";
import { requireTenantId, resolveBranchInTenant } from "../auth/tenant-scope.js";
import {
  createMidtransQrisCharge,
  fetchMidtransTransactionStatus,
  getMidtransGatewayStatus,
  getPosQrisSession,
  savePosQrisSession,
  updatePosQrisSessionStatus
} from "../payments/midtrans-qris.service.js";
import { getQrisBillingConfig } from "../console/console-billing-qris.service.js";

const PosQrisChargeBodySchema = t.Object({
  branchId: t.Optional(t.String()),
  orderId: t.Optional(t.String()),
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

export const posQrisRoutes = new Elysia({ prefix: "/api/pos/qris" })
  .post(
    "/charge",
    async ({ tenant, body, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "POS QRIS charge");
        const branch = await resolveBranchInTenant(
          db,
          tenantId,
          body.branchId || tenant?.branchId,
          tenant?.assignedBranchId
        );

        const amount = normalizeMidtransGrossAmount(body.amount);
        const orderId =
          body.orderId?.trim() ||
          `POS-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

        const existing = getPosQrisSession(orderId);
        if (
          existing &&
          existing.tenantId === tenantId &&
          existing.amount === amount &&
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
            const charge = await createMidtransQrisCharge({
              orderId,
              grossAmount: amount,
              expiresInMinutes: 15,
              itemDetails: body.items,
              customerDetails: body.customerName ? { first_name: body.customerName } : undefined
            });

            const session = {
              orderId: charge.orderId,
              tenantId,
              branchId: branch.id,
              amount: charge.grossAmount,
              provider: "MIDTRANS" as const,
              mode: charge.mode,
              transactionId: charge.transactionId,
              qrString: charge.qrString,
              qrImageUrl: charge.qrImageUrl,
              transactionStatus: charge.transactionStatus,
              normalizedStatus: charge.normalizedStatus,
              expiresAt: charge.expiresAt.toISOString(),
              paidAt: null,
              createdAt: new Date().toISOString()
            };
            savePosQrisSession(session);

            return {
              success: true,
              data: session
            };
          } catch (err: any) {
            // Fallback ke EMVCo / simulasi lokal agar kasir tetap jalan saat Midtrans tidak terjangkau
            const fallbackPayload = await buildFallbackPosQrString(orderId, amount);
            const fallbackSession = {
              orderId,
              tenantId,
              branchId: branch.id,
              amount,
              provider: "SIMULATION" as const,
              mode: gw.mode,
              transactionId: null,
              qrString: fallbackPayload,
              qrImageUrl: null,
              transactionStatus: "pending_fallback",
              normalizedStatus: "PENDING" as const,
              expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
              paidAt: null,
              createdAt: new Date().toISOString()
            };
            savePosQrisSession(fallbackSession);
            return {
              success: true,
              data: {
                ...fallbackSession,
                warning: err?.message || "Gateway Midtrans tidak terjangkau, memakai QR simulasi lokal."
              }
            };
          }
        }

        const fallbackPayload = await buildFallbackPosQrString(orderId, amount);
        const session = {
          orderId,
          tenantId,
          branchId: branch.id,
          amount,
          provider: "SIMULATION" as const,
          mode: gw.mode,
          transactionId: null,
          qrString: fallbackPayload,
          qrImageUrl: null,
          transactionStatus: "pending_simulation",
          normalizedStatus: "PENDING" as const,
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
          paidAt: null,
          createdAt: new Date().toISOString()
        };
        savePosQrisSession(session);
        return { success: true, data: session };
      } catch (err: any) {
        set.status = err?.status || 400;
        return { success: false, error: err?.message || "Gagal membuat QRIS POS." };
      }
    },
    {
      body: PosQrisChargeBodySchema,
      detail: {
        tags: ["POS"],
        summary: "Generate QRIS Dinamis POS (Midtrans Core API / Fallback)"
      }
    }
  )
  .get(
    "/:orderId/status",
    async ({ tenant, params, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "POS QRIS status");
        const orderId = String(params.orderId || "").trim();
        if (!orderId.startsWith("POS-")) {
          set.status = 400;
          return { success: false, error: "Order ID QRIS POS tidak valid." };
        }

        const session = getPosQrisSession(orderId);
        if (!session) {
          set.status = 404;
          return { success: false, error: "Sesi QRIS POS tidak ditemukan atau sudah kadaluarsa." };
        }

        if (session.tenantId !== tenantId) {
          set.status = 403;
          return { success: false, error: "FORBIDDEN_TENANT_SCOPE" };
        }

        if (session && session.normalizedStatus === "PAID") {
          return {
            success: true,
            data: {
              orderId,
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
        if (gw.configured && session?.provider !== "SIMULATION") {
          const res = await fetchMidtransTransactionStatus(orderId);
          updatePosQrisSessionStatus(orderId, res.normalizedStatus, res.transactionStatus, res.transactionId);

          return {
            success: true,
            data: {
              orderId,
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
            provider: session?.provider || "SIMULATION",
            mode: gw.mode,
            status: session?.normalizedStatus || "PENDING",
            paid: session?.normalizedStatus === "PAID",
            transactionStatus: session?.transactionStatus || "pending",
            transactionId: session?.transactionId || null,
            paidAt: session?.paidAt || null
          }
        };
      } catch (err: any) {
        set.status = err?.status || 400;
        return { success: false, error: err?.message || "Gagal memeriksa status QRIS POS." };
      }
    },
    {
      detail: {
        tags: ["POS"],
        summary: "Cek Status Pembayaran QRIS POS"
      }
    }
  );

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
