import { db, schema } from "@apoteku/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { normalizeCashAccountFromMethod } from "@apoteku/core";
import {
  assertBranchBelongsToTenant,
  requireTenantId,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";
import {
  DEBT_PAYMENT_MUTATION_CATEGORY,
  getDebtPayments,
  getDebtSummary
} from "./finance-debt.service.js";

function classifyCashAccount(raw?: string | null): "KAS_LACI" | "KAS_BRANKAS" | "BANK_TRANSFER" {
  const acc = (raw || "KAS_LACI").toUpperCase();
  if (acc.includes("BRANKAS")) return "KAS_BRANKAS";
  if (
    acc.includes("BCA") ||
    acc.includes("BANK") ||
    acc.includes("TRANSFER") ||
    acc.includes("BRI") ||
    acc.includes("MANDIRI")
  ) {
    return "BANK_TRANSFER";
  }
  return "KAS_LACI";
}

export async function deleteCashMutation(mutationId: string, tenantIdCandidate?: string) {
  const tenantId = requireTenantId(tenantIdCandidate, "keuangan");
  const [mut] = await db
    .select({
      id: schema.cashMutations.id,
      refNumber: schema.cashMutations.refNumber,
      amount: schema.cashMutations.amount,
      type: schema.cashMutations.type,
      category: schema.cashMutations.category,
      description: schema.cashMutations.description
    })
    .from(schema.cashMutations)
    .where(and(eq(schema.cashMutations.id, mutationId), eq(schema.cashMutations.tenantId, tenantId)))
    .limit(1);

  if (!mut) {
    throw new Error(`Data mutasi kas dengan ID "${mutationId}" tidak ditemukan`);
  }

  await db
    .delete(schema.cashMutations)
    .where(and(eq(schema.cashMutations.id, mutationId), eq(schema.cashMutations.tenantId, tenantId)));

  return {
    success: true,
    message: `Mutasi kas "${mut.refNumber}" (${mut.category} - Rp ${Number(mut.amount).toLocaleString("id-ID")}) berhasil dihapus.`,
    data: {
      deletedId: mut.id,
      refNumber: mut.refNumber
    }
  };
}

export async function recordCashMutation(payload: {
  tenantId?: string;
  branchId?: string;
  type: "IN" | "OUT";
  category: string;
  account?: string;
  refNumber?: string;
  amount: number;
  description?: string;
  operator?: string;
  transactionDate?: Date;
}) {
  const tenantId = requireTenantId(payload.tenantId, "keuangan");
  const branch = await resolveBranchInTenant(db, tenantId, payload.branchId);
  const branchId = branch.id;

  const prefix = payload.type === "IN" ? "KSM" : "BOP";
  const refNumber =
    payload.refNumber ||
    `${prefix}-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;

  const [created] = await db
    .insert(schema.cashMutations)
    .values({
      id: crypto.randomUUID(),
      tenantId,
      branchId,
      type: payload.type,
      category: payload.category,
      account: payload.account || "KAS_LACI",
      refNumber,
      amount: String(payload.amount),
      description: payload.description,
      operator: payload.operator || "Staf Keuangan",
      transactionDate: payload.transactionDate || new Date()
    })
    .returning();

  return {
    success: true,
    message: `Mutasi ${payload.type === "IN" ? "Kas Masuk" : "Kas Keluar"} ${refNumber} berhasil dicatat.`,
    data: {
      ...created,
      branchName: branch?.name || "Apotek Hafidz Farma",
      amount: Number(created.amount)
    }
  };
}

export async function recordQrisPayout(payload: {
  tenantId?: string;
  branchId?: string;
  amount: number;
  operator?: string;
}) {
  const tenantId = requireTenantId(payload.tenantId, "keuangan");
  const amount = Number(payload.amount);
  const refNumber = `SET-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;

  const branch = await resolveBranchInTenant(db, tenantId, payload.branchId);
  const branchId = branch.id;

  const [created] = await db
    .insert(schema.cashMutations)
    .values({
      id: crypto.randomUUID(),
      tenantId,
      branchId,
      type: "IN",
      category: "Settlement QRIS",
      account: "BANK_TRANSFER",
      refNumber,
      amount: String(amount),
      description: "Penarikan Dana QRIS (Xendit) ke Rekening Bank Operasional Apotek",
      operator: payload.operator || "Sistem Otomatis (Xendit)",
      transactionDate: new Date()
    })
    .returning();

  return {
    success: true,
    message: `Penarikan dana QRIS sebesar Rp ${amount.toLocaleString("id-ID")} berhasil disetorkan ke Rekening Bank Operasional.`,
    data: {
      ...created,
      branchName: branch?.name || "Apotek Hafidz Farma",
      amount: Number(created.amount)
    }
  };
}

export async function getCashflow(branchId?: string, tenantIdCandidate?: string) {
  const tenantId = requireTenantId(tenantIdCandidate, "keuangan");
  if (branchId && branchId !== "ALL") {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
  }
  const debtSummary = await getDebtSummary(branchId, tenantId);
  const recentDebtPayments = await getDebtPayments({ tenantId, branchId, limit: 100 });

  const mutConditions = [eq(schema.cashMutations.tenantId, tenantId)];
  if (branchId && branchId !== "ALL") {
    mutConditions.push(eq(schema.cashMutations.branchId, branchId));
  }
  const mutations = await db
    .select({
      id: schema.cashMutations.id,
      branchId: schema.cashMutations.branchId,
      branchName: schema.branches.name,
      type: schema.cashMutations.type,
      category: schema.cashMutations.category,
      account: schema.cashMutations.account,
      refNumber: schema.cashMutations.refNumber,
      amount: schema.cashMutations.amount,
      description: schema.cashMutations.description,
      operator: schema.cashMutations.operator,
      transactionDate: schema.cashMutations.transactionDate
    })
    .from(schema.cashMutations)
    .leftJoin(schema.branches, eq(schema.cashMutations.branchId, schema.branches.id))
    .where(and(...mutConditions))
    .orderBy(desc(schema.cashMutations.transactionDate))
    .limit(100);

  let posCashTotal = 0;
  let posQrisTotal = 0;
  let posOtherNonCash = 0;
  try {
    const salesAgg = await db
      .select({
        cashSales: sql<number>`COALESCE(SUM(
          CASE 
            WHEN ${schema.salesTransactions.paymentMethod} IN ('CASH', 'RESEP') 
              THEN (${schema.salesTransactions.paidAmount} - ${schema.salesTransactions.changeAmount})
            WHEN ${schema.salesTransactions.paymentMethod} = 'TEMPO' 
              THEN ${schema.salesTransactions.paidAmount}
            ELSE 0 
          END
        ), 0)::numeric`,
        qrisSales: sql<number>`COALESCE(SUM(
          CASE 
            WHEN ${schema.salesTransactions.paymentMethod} = 'QRIS' 
              THEN ${schema.salesTransactions.grandTotal} 
            ELSE 0 
          END
        ), 0)::numeric`,
        bankTransferSales: sql<number>`COALESCE(SUM(
          CASE 
            WHEN ${schema.salesTransactions.paymentMethod} IN ('TRANSFER', 'DEBIT', 'CREDIT') 
              THEN ${schema.salesTransactions.paidAmount} 
            ELSE 0 
          END
        ), 0)::numeric`
      })
      .from(schema.salesTransactions)
      .where(
        and(
          eq(schema.salesTransactions.tenantId, tenantId),
          branchId && branchId !== "ALL"
            ? eq(schema.salesTransactions.branchId, branchId)
            : undefined
        )
      );

    posCashTotal = Number(salesAgg[0]?.cashSales || 0);
    posQrisTotal = Number(salesAgg[0]?.qrisSales || 0);
    posOtherNonCash = Number(salesAgg[0]?.bankTransferSales || 0);
  } catch (_) {}

  const totalQrisPaidOut = mutations
    .filter((m) => m.category === "Settlement QRIS" || (m.description && m.description.includes("QRIS")))
    .reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const qrisBalance = Math.max(0, posQrisTotal - totalQrisPaidOut);

  let cashInLaci = 0;
  let cashOutLaci = 0;
  let cashInBrankas = 0;
  let cashOutBrankas = 0;
  let cashInBank = 0;
  let cashOutBank = 0;

  for (const m of mutations) {
    const amt = Number(m.amount || 0);
    const acc = classifyCashAccount(m.account);
    if (m.type === "IN") {
      if (acc === "KAS_BRANKAS") cashInBrankas += amt;
      else if (acc === "BANK_TRANSFER") cashInBank += amt;
      else cashInLaci += amt;
    } else {
      if (acc === "KAS_BRANKAS") cashOutBrankas += amt;
      else if (acc === "BANK_TRANSFER") cashOutBank += amt;
      else cashOutLaci += amt;
    }
  }

  const recentPaymentRefs = Array.from(
    new Set(recentDebtPayments.map((p) => p.paymentNumber).filter(Boolean))
  );
  const matchingDebtMutations =
    recentPaymentRefs.length > 0
      ? await db
          .select({
            branchId: schema.cashMutations.branchId,
            refNumber: schema.cashMutations.refNumber
          })
          .from(schema.cashMutations)
          .where(
            and(
              eq(schema.cashMutations.tenantId, tenantId),
              eq(schema.cashMutations.category, DEBT_PAYMENT_MUTATION_CATEGORY),
              inArray(schema.cashMutations.refNumber, recentPaymentRefs)
            )
          )
      : [];
  const recordedDebtMutationKeys = new Set(
    matchingDebtMutations.map((m) => `${m.branchId}::${m.refNumber}`)
  );

  let debtPaidLaci = 0;
  let debtPaidBrankas = 0;
  let debtPaidBank = 0;
  for (const p of recentDebtPayments) {
    if (recordedDebtMutationKeys.has(`${p.branchId || ""}::${p.paymentNumber}`)) {
      continue;
    }
    const normAcc = normalizeCashAccountFromMethod(p.paymentMethod);
    if (normAcc === "KAS_BRANKAS") {
      debtPaidBrankas += p.amountPaid;
    } else if (normAcc === "BANK_TRANSFER") {
      debtPaidBank += p.amountPaid;
    } else {
      debtPaidLaci += p.amountPaid;
    }
  }

  const kasLaci = Math.max(0, posCashTotal + cashInLaci - cashOutLaci - debtPaidLaci);
  const kasBrankas = Math.max(0, cashInBrankas - cashOutBrankas - debtPaidBrankas);
  const bankBalance = Math.max(0, posOtherNonCash + cashInBank - debtPaidBank - cashOutBank);
  const totalKasBank = kasLaci + kasBrankas + bankBalance;

  const combinedEntries: Array<{
    id: string;
    branchId: string;
    branchName: string;
    time: string;
    type: "IN" | "OUT";
    category: string;
    account: "KAS_LACI" | "KAS_BRANKAS" | "BANK_TRANSFER" | "BANK_BCA";
    refNumber: string;
    amount: number;
    balance: number;
    operator: string;
    description: string;
  }> = [];

  for (const m of mutations) {
    combinedEntries.push({
      id: m.id,
      branchId: m.branchId,
      branchName: m.branchName || "Apotek Hafidz Farma",
      time: m.transactionDate
        ? new Date(m.transactionDate).toISOString().replace("T", " ").substring(0, 16)
        : "-",
      type: m.type as "IN" | "OUT",
      category: m.category,
      account: classifyCashAccount(m.account),
      refNumber: m.refNumber,
      amount: Number(m.amount),
      balance: 0,
      operator: m.operator || "Staf Keuangan",
      description: m.description || m.category
    });
  }

  for (const p of recentDebtPayments) {
    if (recordedDebtMutationKeys.has(`${p.branchId || ""}::${p.paymentNumber}`)) {
      continue;
    }
    const normAcc = normalizeCashAccountFromMethod(p.paymentMethod);

    combinedEntries.push({
      id: `dp-${p.id}`,
      branchId: p.branchId || "1",
      branchName: p.branchName || "Apotek Hafidz Farma",
      time: p.paymentDate ? `${p.paymentDate} 10:00` : "-",
      type: "OUT",
      category: "Pelunasan PBF",
      account: normAcc,
      refNumber: p.paymentNumber,
      amount: p.amountPaid,
      balance: 0,
      operator: p.paidByName || "Bagian Keuangan",
      description: `Pelunasan Faktur ${p.invoiceNumber} (${p.supplierName})`
    });
  }

  combinedEntries.sort((a, b) => (b.time > a.time ? 1 : -1));

  let cur = totalKasBank;
  for (let i = 0; i < combinedEntries.length; i++) {
    combinedEntries[i].balance = cur;
    if (combinedEntries[i].type === "IN") {
      cur -= combinedEntries[i].amount;
    } else {
      cur += combinedEntries[i].amount;
    }
  }

  return {
    kasLaci,
    kasBrankas,
    bankBalance,
    bcaBalance: bankBalance,
    qrisBalance,
    totalKasBank,
    totalDebt: debtSummary.totalRemainingDebt,
    entries: combinedEntries
  };
}
