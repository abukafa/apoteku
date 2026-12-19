import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import { financeService } from "./finance.service.js";
import { requireTenantId } from "../auth/tenant-scope.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const financeRoutes = new Elysia({ prefix: "/api/finance" })
  .derive((ctx: any) => {
    const tenantId = ctx.tenant?.tenantId || (ctx.headers?.["x-tenant-id"] as string) || undefined;
    const assignedBranchId = ctx.tenant?.assignedBranchId || null;
    const branchId = assignedBranchId || (ctx.headers?.["x-branch-id"] as string) || undefined;
    const userId = ctx.tenant?.userId || (ctx.headers?.["x-user-id"] as string) || undefined;
    const userRole = ctx.tenant?.role || (ctx.headers?.["x-user-role"] as string) || undefined;
    return { tenantId, assignedBranchId, branchId, userId, userRole };
  })
  // 1. GET DEBT PAYMENTS HISTORY
  .get(
    "/debt-payments",
    async ({ query, tenantId, assignedBranchId, branchId, userRole }) => {
      try {
        const resolvedTenantId = requireTenantId(tenantId, "riwayat pembayaran hutang");
        const isMultiBranchUser = !assignedBranchId && (userRole === "OWNER" || userRole === "SUPERADMIN" || !branchId || branchId === "ALL");
        const targetBranch = isMultiBranchUser ? (query.branch_id || "ALL") : (assignedBranchId || branchId);
        const limit = query.limit ? Number(query.limit) : 50;
        const data = await financeService.getDebtPayments({
          tenantId: resolvedTenantId,
          branchId: targetBranch,
          invoiceId: query.invoice_id,
          limit
        });
        return { success: true, data };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        invoice_id: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Riwayat Pembayaran Pelunasan Hutang Faktur PBF"
      }
    }
  )

  // 2. GET DEBT SUMMARY (HUTANG JATUH TEMPO)
  .get(
    "/debt-summary",
    async ({ query, tenantId, assignedBranchId, branchId, userRole }) => {
      try {
        const resolvedTenantId = requireTenantId(tenantId, "ringkasan hutang");
        const isMultiBranchUser = !assignedBranchId && (userRole === "OWNER" || userRole === "SUPERADMIN" || !branchId || branchId === "ALL");
        const targetBranch = isMultiBranchUser ? (query.branch_id || "ALL") : (assignedBranchId || branchId);
        const data = await financeService.getDebtSummary(targetBranch, resolvedTenantId);
        return { success: true, data };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String())
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Ringkasan Total Hutang Dagang PBF"
      }
    }
  )

  // 2B. GET CASHFLOW & BANK BALANCE
  .get(
    "/cashflow",
    async ({ query, tenantId, assignedBranchId, branchId, userRole }) => {
      try {
        const resolvedTenantId = requireTenantId(tenantId, "arus kas");
        const isMultiBranchUser = !assignedBranchId && (userRole === "OWNER" || userRole === "SUPERADMIN" || !branchId || branchId === "ALL");
        const targetBranch = isMultiBranchUser ? (query.branch_id || "ALL") : (assignedBranchId || branchId);
        const data = await financeService.getCashflow(targetBranch, resolvedTenantId);
        return { success: true, data };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String())
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Arus Kas Masuk/Keluar & Saldo Kasir serta Rekening Bank"
      }
    }
  )

  // 2C. RECORD CASH MUTATION (KAS KECIL / BIAYA OPERASIONAL)
  .post(
    "/cash-mutations",
    async ({ body, tenantId, branchId, userId }) => {
      try {
        const targetBranch = body.branchId || branchId;
        let operatorName = body.operator;
        if (!operatorName && userId && UUID_RE.test(userId)) {
          const [u] = await db
            .select({ fullName: schema.users.fullName })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);
          if (u) operatorName = u.fullName;
        }

        const res = await financeService.recordCashMutation({
          tenantId,
          branchId: targetBranch,
          type: body.type,
          category: body.category,
          account: body.account,
          refNumber: body.refNumber,
          amount: Number(body.amount),
          description: body.description,
          operator: operatorName
        });
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        branchId: t.Optional(t.String()),
        type: t.Union([t.Literal("IN"), t.Literal("OUT")]),
        category: t.String(),
        account: t.Optional(t.String()),
        refNumber: t.Optional(t.String()),
        amount: t.Number({ minimum: 1 }),
        description: t.Optional(t.String()),
        operator: t.Optional(t.String())
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Catat Mutasi Kas Masuk / Kas Keluar (Buku Kas & Kas Kecil)"
      }
    }
  )

  // 2D. RECORD QRIS PAYOUT
  .post(
    "/qris-payout",
    async ({ body, tenantId, branchId }) => {
      try {
        const targetBranch = body.branchId || branchId;
        const res = await financeService.recordQrisPayout({
          tenantId,
          branchId: targetBranch,
          amount: Number(body.amount),
          operator: body.operator
        });
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        branchId: t.Optional(t.String()),
        amount: t.Number({ minimum: 1 }),
        operator: t.Optional(t.String())
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Penarikan Dana / Settlement Saldo QRIS Xendit ke Rekening Bank Operasional"
      }
    }
  )

  // 3. RECORD DEBT PAYMENT
  .post(
    "/debt-payments",
    async ({ body, tenantId, branchId, userId }) => {
      try {
        const targetBranch = body.branchId || branchId;
        const res = await financeService.recordDebtPayment({
          tenantId,
          branchId: targetBranch,
          purchaseInvoiceId: body.purchaseInvoiceId,
          amountPaid: Number(body.amountPaid),
          paymentMethod: body.paymentMethod,
          paymentAccount: body.paymentAccount,
          paymentDate: body.paymentDate,
          paymentNumber: body.paymentNumber,
          receiptScanUrl: body.receiptScanUrl,
          paidBy: body.paidBy || userId
        });
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        purchaseInvoiceId: t.String(),
        branchId: t.Optional(t.String()),
        amountPaid: t.Number({ minimum: 1 }),
        paymentMethod: t.String(),
        paymentAccount: t.Optional(t.String()),
        paymentDate: t.Optional(t.String()),
        paymentNumber: t.Optional(t.String()),
        receiptScanUrl: t.Optional(t.String()),
        paidBy: t.Optional(t.String())
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Catat Pelunasan Hutang Faktur Pembelian PBF"
      }
    }
  )

  // 4. DELETE / VOID DEBT PAYMENT (BATALKAN PEMBAYARAN HUTANG)
  .delete(
    "/debt-payments/:id",
    async ({ params, tenantId }) => {
      try {
        const res = await financeService.deleteDebtPayment(params.id, tenantId);
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({
        id: t.String()
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Batalkan Pelunasan Hutang & Pulihkan Saldo Tagihan Faktur"
      }
    }
  )

  // 5. DELETE CASH MUTATION (HAPUS MUTASI KAS KECIL & OPERASIONAL)
  .delete(
    "/cash-mutations/:id",
    async ({ params, tenantId }) => {
      try {
        const res = await financeService.deleteCashMutation(params.id, tenantId);
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({
        id: t.String()
      }),
      detail: {
        tags: ["Keuangan & Hutang"],
        summary: "Hapus Entri Mutasi Kas Kecil & Operasional"
      }
    }
  );
