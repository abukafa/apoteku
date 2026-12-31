import { Elysia, t } from "elysia";
import { toConsoleActor } from "./console-health.service.js";
import { listTenantInvoices, verifyBillingInvoice } from "./console.service.js";
import {
  createBillingInvoice,
  getBillingOverview,
  submitInvoicePayment
} from "./console-modules.service.js";
import {
  createBillingVoucher,
  deleteBillingVoucher,
  getTenantSubscriptionGuardStatus,
  listBillingVouchers,
  toggleBillingVoucher,
  validateVoucherForAmount
} from "./console-vouchers.service.js";
import {
  cancelScheduledDowngrade,
  createSubscriptionPlan,
  generateDueRenewalInvoices,
  getInvoiceDynamicQris,
  handleMidtransWebhook,
  requestPlanUpgrade,
  switchBillingInvoiceChannel,
  syncBillingInvoiceQrisStatus,
  updateQrisBillingConfig,
  updateSubscriptionPlan
} from "./console-billing.service.js";

export const consoleBillingRoutes = new Elysia()
  .get("/billing/tenants/:id/invoices", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await listTenantInvoices(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
      return { success: false, error: err.message };
    }
  })

  .post("/billing/invoices/:id/verify", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await verifyBillingInvoice(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, message: "Pembayaran invoice berhasil diverifikasi.", data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_SUPERADMIN_ONLY" ? 403 : 400;
      return {
        success: false,
        error:
          err.message === "FORBIDDEN_SUPERADMIN_ONLY"
            ? "Akses ditolak: hanya Superadmin yang dapat memverifikasi pembayaran tagihan."
            : err.message
      };
    }
  })

  // Webhook payment gateway Midtrans (public endpoint, verifikasi signature SHA-512)
  .post("/billing/webhook/:gateway", async ({ params, body, set }: any) => {
    const gw = String(params.gateway || "").trim().toUpperCase();
    const payload = body && typeof body === "object" ? (body as Record<string, unknown>) : {};

    if (gw === "MIDTRANS") {
      try {
        const result = await handleMidtransWebhook(payload);
        return {
          success: true,
          gateway: "MIDTRANS",
          ...result
        };
      } catch (err: any) {
        if (err?.message === "INVALID_MIDTRANS_SIGNATURE") {
          set.status = 401;
          return { success: false, error: "Signature webhook Midtrans tidak valid." };
        }
        set.status = 400;
        return { success: false, error: err?.message || "Gagal memproses webhook Midtrans." };
      }
    }

    return {
      success: true,
      received: true,
      gateway: gw,
      payloadKeys: Object.keys(payload)
    };
  })

  .get(
    "/billing/overview",
    async ({ currentUserId, currentUserRole, tenant, query, set }: any) => {
      try {
        const data = await getBillingOverview(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          { search: query.search, status: query.status }
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    { query: t.Object({ search: t.Optional(t.String()), status: t.Optional(t.String()) }) }
  )

  .post(
    "/billing/invoices",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await createBillingInvoice(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Invoice baru berhasil dibuat.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        tenantId: t.String(),
        amount: t.Number(),
        paymentMethod: t.Optional(t.String()),
        notes: t.Optional(t.String())
      })
    }
  )

  .post(
    "/billing/invoices/:id/submit-payment",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await submitInvoicePayment(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body
        );
        return { success: true, message: "Konfirmasi pembayaran QRIS dikirim untuk verifikasi.", data };
      } catch (err: any) {
        set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        paymentMethod: t.Optional(t.String()),
        gatewayRef: t.Optional(t.String()),
        payerName: t.Optional(t.String()),
        paymentRef: t.Optional(t.String()),
        proofImageUrl: t.Optional(t.String()),
        notes: t.Optional(t.String())
      })
    }
  )

  .post(
    "/billing/plans",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await createSubscriptionPlan(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Paket subscription berhasil dibuat.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        code: t.String(),
        name: t.String(),
        billingCycle: t.String(),
        pricingModel: t.Optional(t.String()),
        price: t.Number(),
        minBranches: t.Optional(t.Number()),
        maxBranches: t.Number(),
        maxUsers: t.Optional(t.Number()),
        userQuotaPerBranch: t.Optional(t.Number()),
        trialDays: t.Optional(t.Number())
      })
    }
  )

  .patch(
    "/billing/plans/:id",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await updateSubscriptionPlan(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body
        );
        return { success: true, message: "Paket subscription berhasil diperbarui.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        pricingModel: t.Optional(t.String()),
        price: t.Optional(t.Number()),
        minBranches: t.Optional(t.Number()),
        maxBranches: t.Optional(t.Number()),
        maxUsers: t.Optional(t.Number()),
        userQuotaPerBranch: t.Optional(t.Number()),
        trialDays: t.Optional(t.Number()),
        isActive: t.Optional(t.Boolean())
      })
    }
  )

  .post(
    "/billing/qris-config",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await updateQrisBillingConfig(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Konfigurasi QRIS Dinamis & Auto-Billing disimpan.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        qrisStaticPayload: t.String(),
        qrisMerchantName: t.Optional(t.String()),
        billingAutoGenerateDaysBefore: t.Optional(t.Number()),
        enabledPaymentChannels: t.Optional(t.Array(t.String())),
        manualBankAccounts: t.Optional(
          t.Array(
            t.Object({
              bankName: t.String(),
              accountNumber: t.String(),
              accountHolder: t.String(),
              isActive: t.Optional(t.Boolean())
            })
          )
        )
      })
    }
  )

  .post("/billing/auto-generate", async ({ currentUserId, currentUserRole, tenant, set }: any) => {
    try {
      const data = await generateDueRenewalInvoices(
        toConsoleActor({ currentUserId, currentUserRole, tenant })
      );
      return {
        success: true,
        message: `${data.generatedCount} tagihan perpanjangan otomatis diterbitkan.`,
        data
      };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err.message };
    }
  })

  .post(
    "/billing/upgrade",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await requestPlanUpgrade(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        tenantId: t.Optional(t.String()),
        planId: t.String(),
        paymentMethod: t.Optional(t.String()),
        paymentChannel: t.Optional(t.String()),
        voucherCode: t.Optional(t.String())
      })
    }
  )

  .post(
    "/billing/cancel-downgrade",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await cancelScheduledDowngrade(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Jadwal downgrade dibatalkan.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Optional(t.Object({ tenantId: t.Optional(t.String()) }))
    }
  )

  .get("/billing/invoices/:id/qris", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await getInvoiceDynamicQris(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
      return { success: false, error: err.message };
    }
  })

  .get("/billing/invoices/:id/payment-info", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await getInvoiceDynamicQris(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
      return { success: false, error: err.message };
    }
  })

  .post(
    "/billing/invoices/:id/channel",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await switchBillingInvoiceChannel(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body.channel
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        channel: t.String()
      })
    }
  )

  .get("/billing/invoices/:id/status", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await syncBillingInvoiceQrisStatus(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
      return { success: false, error: err.message };
    }
  })

  .get("/billing/vouchers", async () => {
    const data = await listBillingVouchers();
    return { success: true, data };
  })

  .post(
    "/billing/vouchers",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await createBillingVoucher(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Voucher berhasil dibuat.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        code: t.String(),
        description: t.Optional(t.String()),
        discountType: t.String(),
        discountValue: t.Number(),
        duration: t.Optional(t.String()),
        maxUses: t.Optional(t.Number()),
        expiresAt: t.Optional(t.Nullable(t.String()))
      })
    }
  )

  .patch(
    "/billing/vouchers/:id",
    async ({ params, body, set }: any) => {
      try {
        const data = await toggleBillingVoucher(params.id, body.isActive);
        return { success: true, data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    { body: t.Object({ isActive: t.Boolean() }) }
  )

  .delete("/billing/vouchers/:id", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await deleteBillingVoucher(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, message: "Voucher berhasil dihapus.", data };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err.message };
    }
  })

  .post(
    "/billing/vouchers/validate",
    async ({ body, set }: any) => {
      try {
        const data = await validateVoucherForAmount(body.code, body.baseAmount);
        return { success: true, data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    { body: t.Object({ code: t.String(), baseAmount: t.Number() }) }
  )

  .get("/billing/guard-status", async ({ tenant }: any) => {
    const data = await getTenantSubscriptionGuardStatus(tenant?.tenantId || "");
    return { success: true, data };
  });
