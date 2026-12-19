import { db, schema } from "@apoteku/db";
import { and, desc, eq, or, sql } from "drizzle-orm";
import {
  calculateDebtSettlement,
  calculateDebtVoidReversal,
  formatRupiah,
  generateDebtPaymentNumber,
  normalizeCashAccountFromMethod
} from "@apoteku/core";
import {
  assertCashDrawerReadyForOutflow,
  reverseCashOutflowMutationOnVoid
} from "../erp/direct-purchase.service.js";
import {
  assertBranchBelongsToTenant,
  requireTenantId,
  resolveActorUserIdForTenant,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";

export const DEBT_PAYMENT_MUTATION_CATEGORY = "PELUNASAN_HUTANG_PBF";

export interface RecordDebtPaymentPayload {
  tenantId?: string;
  purchaseInvoiceId: string;
  branchId?: string;
  amountPaid: number;
  paymentMethod: string;
  paymentAccount?: string;
  paymentDate?: string;
  paymentNumber?: string;
  receiptScanUrl?: string;
  paidBy?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

export async function recordDebtPayment(payload: RecordDebtPaymentPayload) {
  const tenantId = requireTenantId(payload.tenantId, "keuangan");

  const numericLegacyId = Number(payload.purchaseInvoiceId);
  const invoiceCondition = isUuid(payload.purchaseInvoiceId)
    ? eq(schema.purchaseInvoices.id, payload.purchaseInvoiceId)
    : !isNaN(numericLegacyId) && numericLegacyId > 0
      ? or(
          eq(schema.purchaseInvoices.invoiceNumber, payload.purchaseInvoiceId),
          eq(schema.purchaseInvoices.legacyIdPembelian, numericLegacyId)
        )
      : eq(schema.purchaseInvoices.invoiceNumber, payload.purchaseInvoiceId);

  const [invoice] = await db
    .select({
      id: schema.purchaseInvoices.id,
      invoiceNumber: schema.purchaseInvoices.invoiceNumber,
      branchId: schema.purchaseInvoices.branchId,
      supplierId: schema.purchaseInvoices.supplierId,
      grandTotal: schema.purchaseInvoices.grandTotal,
      paidAmount: schema.purchaseInvoices.paidAmount,
      isPaidOff: schema.purchaseInvoices.isPaidOff,
      supplierName: schema.suppliers.name
    })
    .from(schema.purchaseInvoices)
    .leftJoin(schema.suppliers, eq(schema.purchaseInvoices.supplierId, schema.suppliers.id))
    .where(and(eq(schema.purchaseInvoices.tenantId, tenantId), invoiceCondition))
    .limit(1);

  if (!invoice) {
    throw new Error(`Faktur Pembelian dengan referensi ${payload.purchaseInvoiceId} tidak ditemukan`);
  }

  const currentPaid = Number(invoice.paidAmount || 0);
  const grandTotal = Number(invoice.grandTotal || 0);
  const paymentAmount = Number(payload.amountPaid || 0);

  if (paymentAmount <= 0) {
    throw new Error("Nominal pembayaran harus lebih besar dari 0");
  }

  const settlement = calculateDebtSettlement(grandTotal, currentPaid, paymentAmount);
  const now = new Date();
  const paymentNumber = payload.paymentNumber || generateDebtPaymentNumber(undefined, now);
  const paymentId = crypto.randomUUID();
  const paymentDateStr = payload.paymentDate || now.toISOString().slice(0, 10);

  const paymentAccount = normalizeCashAccountFromMethod(
    payload.paymentAccount || payload.paymentMethod
  );

  const candidatePaidBy = isUuid(payload.paidBy) ? payload.paidBy : undefined;
  const paidBy = await resolveActorUserIdForTenant(db, candidatePaidBy, tenantId);
  if (!paidBy) {
    throw new Error("Identitas petugas tenant tidak ditemukan untuk pembayaran hutang");
  }

  const rawPaidByName = typeof payload.paidBy === "string" ? payload.paidBy.trim() : "";
  let operatorName = rawPaidByName && !isUuid(rawPaidByName) ? rawPaidByName : "Bagian Keuangan";
  if (isUuid(paidBy)) {
    const [payer] = await db
      .select({ fullName: schema.users.fullName })
      .from(schema.users)
      .where(eq(schema.users.id, paidBy))
      .limit(1);
    if (payer?.fullName) operatorName = payer.fullName;
  }

  const resolvedBranch = await resolveBranchInTenant(
    db,
    tenantId,
    isUuid(payload.branchId) ? payload.branchId : invoice.branchId
  );
  const branchId = resolvedBranch.id;

  const createdPayment = await db.transaction(async (tx) => {
    await assertCashDrawerReadyForOutflow({
      branchId: branchId!,
      tenantId,
      paymentAccount,
      amount: paymentAmount,
      actionLabel: "Pembayaran Hutang"
    });

    const [inserted] = await tx
      .insert(schema.debtPayments)
      .values({
        id: paymentId,
        tenantId,
        branchId: branchId!,
        purchaseInvoiceId: invoice.id,
        paymentNumber,
        paymentDate: paymentDateStr,
        paymentMethod: payload.paymentMethod || paymentAccount,
        amountPaid: String(paymentAmount),
        receiptScanUrl: payload.receiptScanUrl || null,
        paidBy
      })
      .returning();

    await tx
      .update(schema.purchaseInvoices)
      .set({
        paidAmount: String(settlement.newPaidAmount),
        isPaidOff: settlement.isPaidOff
      })
      .where(eq(schema.purchaseInvoices.id, invoice.id));

    await tx.insert(schema.cashMutations).values({
      id: crypto.randomUUID(),
      tenantId,
      branchId: branchId!,
      type: "OUT",
      category: DEBT_PAYMENT_MUTATION_CATEGORY,
      account: paymentAccount,
      refNumber: paymentNumber,
      amount: String(paymentAmount),
      description: `Pelunasan Hutang PBF Faktur ${invoice.invoiceNumber} (${invoice.supplierName || "PBF"})`,
      operator: operatorName,
      transactionDate: now
    });

    return inserted;
  });

  return {
    success: true,
    message: `Pelunasan hutang ${paymentNumber} berhasil dicatat. Status Faktur: ${settlement.isPaidOff ? "LUNAS (PAID)" : "SEBAGIAN (PARTIAL)"}`,
    data: {
      payment: {
        id: createdPayment.id,
        paymentNumber: createdPayment.paymentNumber,
        paymentDate: createdPayment.paymentDate,
        paymentMethod: createdPayment.paymentMethod,
        paymentAccount,
        amountPaid: Number(createdPayment.amountPaid),
        receiptScanUrl: createdPayment.receiptScanUrl
      },
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        supplierName: invoice.supplierName,
        grandTotal,
        previousPaid: currentPaid,
        newPaidAmount: settlement.newPaidAmount,
        remainingDebt: settlement.remainingDebt,
        isPaidOff: settlement.isPaidOff
      }
    }
  };
}

export async function getDebtPayments(
  params: { tenantId?: string; branchId?: string; invoiceId?: string; limit?: number } = {}
) {
  const tenantId = requireTenantId(params.tenantId, "keuangan");
  const limit = Math.min(params.limit || 50, 100);
  const conditions = [eq(schema.debtPayments.tenantId, tenantId)];

  if (params.branchId && params.branchId !== "ALL") {
    await assertBranchBelongsToTenant(db, params.branchId, tenantId);
    conditions.push(eq(schema.debtPayments.branchId, params.branchId));
  }
  if (params.invoiceId) {
    conditions.push(eq(schema.debtPayments.purchaseInvoiceId, params.invoiceId));
  }

  const payments = await db
    .select({
      id: schema.debtPayments.id,
      branchId: schema.debtPayments.branchId,
      paymentNumber: schema.debtPayments.paymentNumber,
      paymentDate: schema.debtPayments.paymentDate,
      paymentMethod: schema.debtPayments.paymentMethod,
      amountPaid: schema.debtPayments.amountPaid,
      receiptScanUrl: schema.debtPayments.receiptScanUrl,
      createdAt: schema.debtPayments.createdAt,
      invoiceNumber: schema.purchaseInvoices.invoiceNumber,
      supplierName: schema.suppliers.name,
      branchName: schema.branches.name,
      paidBy: schema.debtPayments.paidBy,
      paidByName: schema.users.fullName
    })
    .from(schema.debtPayments)
    .leftJoin(
      schema.purchaseInvoices,
      eq(schema.debtPayments.purchaseInvoiceId, schema.purchaseInvoices.id)
    )
    .leftJoin(schema.suppliers, eq(schema.purchaseInvoices.supplierId, schema.suppliers.id))
    .leftJoin(schema.branches, eq(schema.debtPayments.branchId, schema.branches.id))
    .leftJoin(schema.users, eq(schema.debtPayments.paidBy, schema.users.id))
    .where(and(...conditions))
    .orderBy(desc(schema.debtPayments.createdAt))
    .limit(limit);

  return payments.map((p) => ({
    id: p.id,
    branchId: p.branchId,
    paymentNumber: p.paymentNumber,
    paymentDate: p.paymentDate,
    paymentMethod: p.paymentMethod,
    amountPaid: Number(p.amountPaid),
    receiptScanUrl: p.receiptScanUrl,
    invoiceNumber: p.invoiceNumber || "-",
    supplierName: p.supplierName || "Distributor PBF",
    branchName: p.branchName || "Cabang",
    paidBy: p.paidBy,
    paidByName: p.paidByName || "Bagian Keuangan"
  }));
}

export async function getDebtSummary(branchId?: string, tenantIdCandidate?: string) {
  const tenantId = requireTenantId(tenantIdCandidate, "keuangan");
  const conditions = [eq(schema.purchaseInvoices.tenantId, tenantId)];
  if (branchId && branchId !== "ALL") {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
    conditions.push(eq(schema.purchaseInvoices.branchId, branchId));
  }

  const [agg] = await db
    .select({
      totalInvoices: sql<number>`COUNT(*)::int`,
      totalGrandTotal: sql<number>`COALESCE(SUM(${schema.purchaseInvoices.grandTotal}), 0)::numeric`,
      totalPaid: sql<number>`COALESCE(SUM(${schema.purchaseInvoices.paidAmount}), 0)::numeric`,
      unpaidCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.purchaseInvoices.isPaidOff} = false)::int`,
      paidOffCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.purchaseInvoices.isPaidOff} = true)::int`
    })
    .from(schema.purchaseInvoices)
    .where(and(...conditions));

  const grand = Number(agg?.totalGrandTotal || 0);
  const paid = Number(agg?.totalPaid || 0);
  const unpaid = Math.max(0, grand - paid);

  return {
    totalInvoices: agg?.totalInvoices || 0,
    totalPurchases: grand,
    totalPaid: paid,
    totalRemainingDebt: unpaid,
    unpaidInvoicesCount: agg?.unpaidCount || 0,
    paidOffInvoicesCount: agg?.paidOffCount || 0
  };
}

export async function deleteDebtPayment(paymentId: string, tenantIdCandidate?: string) {
  const tenantId = requireTenantId(tenantIdCandidate, "keuangan");
  const [payment] = await db
    .select({
      id: schema.debtPayments.id,
      branchId: schema.debtPayments.branchId,
      paymentNumber: schema.debtPayments.paymentNumber,
      amountPaid: schema.debtPayments.amountPaid,
      purchaseInvoiceId: schema.debtPayments.purchaseInvoiceId
    })
    .from(schema.debtPayments)
    .where(and(eq(schema.debtPayments.id, paymentId), eq(schema.debtPayments.tenantId, tenantId)))
    .limit(1);

  if (!payment) {
    throw new Error(`Data pembayaran dengan ID "${paymentId}" tidak ditemukan`);
  }

  const [invoice] = await db
    .select({
      id: schema.purchaseInvoices.id,
      invoiceNumber: schema.purchaseInvoices.invoiceNumber,
      grandTotal: schema.purchaseInvoices.grandTotal,
      paidAmount: schema.purchaseInvoices.paidAmount,
      isPaidOff: schema.purchaseInvoices.isPaidOff
    })
    .from(schema.purchaseInvoices)
    .where(eq(schema.purchaseInvoices.id, payment.purchaseInvoiceId))
    .limit(1);

  const paymentAmount = Number(payment.amountPaid || 0);

  return await db.transaction(async (tx) => {
    let restoredInvoice = null;

    if (invoice) {
      const currentPaid = Number(invoice.paidAmount || 0);
      const grandTotal = Number(invoice.grandTotal || 0);
      const reversal = calculateDebtVoidReversal(grandTotal, currentPaid, paymentAmount);

      await tx
        .update(schema.purchaseInvoices)
        .set({
          paidAmount: String(reversal.newPaidAmount),
          isPaidOff: reversal.isPaidOff
        })
        .where(eq(schema.purchaseInvoices.id, invoice.id));

      restoredInvoice = {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        grandTotal,
        previousPaid: currentPaid,
        newPaidAmount: reversal.newPaidAmount,
        remainingDebt: reversal.remainingDebt,
        isPaidOff: reversal.isPaidOff
      };
    }

    await reverseCashOutflowMutationOnVoid(tx, {
      branchId: payment.branchId,
      category: DEBT_PAYMENT_MUTATION_CATEGORY,
      refNumber: payment.paymentNumber,
      blockedShiftMessage:
        "Pembayaran hutang via Kas Laci Kasir tidak dapat dibatalkan karena shift kasir saat pembayaran sudah ditutup."
    });

    await tx.delete(schema.debtPayments).where(eq(schema.debtPayments.id, payment.id));

    return {
      success: true,
      message: `Bukti pembayaran ${payment.paymentNumber} sebesar ${formatRupiah(paymentAmount)} berhasil dibatalkan. Saldo tagihan faktur telah dipulihkan.`,
      data: {
        deletedPaymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        restoredInvoice
      }
    };
  });
}
