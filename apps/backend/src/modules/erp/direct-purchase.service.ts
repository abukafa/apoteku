import { db, schema } from "@apoteku/db";
import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import {
  formatDirectPurchaseDescription,
  normalizeCashAccountFromMethod,
  parseDirectPurchaseDescription,
  validateDirectPurchaseCashSource,
  type DirectPurchaseAccount
} from "@apoteku/core";
import { shiftService } from "../shift/shift.service.js";

export const DIRECT_PURCHASE_CATEGORY = "PEMBELIAN_LANGSUNG";
export const DIRECT_SUPPLIER_CODE = "DIRECT-CASH";
export const DIRECT_SUPPLIER_NAME = "Pembelian Langsung / Umum";

const isUuid = (val?: string | null) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));

export function normalizeDirectPurchaseAccount(raw?: string | null): DirectPurchaseAccount {
  return normalizeCashAccountFromMethod(raw);
}

/**
 * Validasi terpadu sumber dana pengeluaran kas (Pembelian Langsung / Pelunasan Hutang):
 * memblokir transaksi KAS_LACI jika shift kasir tutup atau saldo laci tidak mencukupi.
 */
export async function assertCashDrawerReadyForOutflow(params: {
  branchId: string;
  tenantId?: string;
  paymentAccount: DirectPurchaseAccount;
  amount: number;
  actionLabel?: string;
}): Promise<void> {
  if (params.paymentAccount !== "KAS_LACI") return;
  const drawer = await getBranchDrawerBalance(params.branchId, params.tenantId);
  const check = validateDirectPurchaseCashSource({
    paymentAccount: params.paymentAccount,
    grandTotal: params.amount,
    isShiftOpen: drawer.isShiftOpen,
    drawerExpectedCash: drawer.expectedCash,
    actionLabel: params.actionLabel
  });
  if (!check.allowed) {
    throw new Error(check.reason || "Saldo Kas Laci Kasir tidak mencukupi atau shift kasir belum dibuka.");
  }
}

/**
 * Menghapus mutasi kas keluar terkait saat transaksi dibatalkan/void,
 * sambil menolak void jika sumber dananya KAS_LACI dan shift kasir saat transaksi sudah ditutup.
 */
export async function reverseCashOutflowMutationOnVoid(
  tx: any,
  params: {
    branchId: string;
    category: string;
    refNumber: string;
    blockedShiftMessage: string;
  }
): Promise<{ reversedAccount: DirectPurchaseAccount | null }> {
  const [mutation] = await tx
    .select()
    .from(schema.cashMutations)
    .where(
      and(
        eq(schema.cashMutations.branchId, params.branchId),
        eq(schema.cashMutations.category, params.category),
        eq(schema.cashMutations.refNumber, params.refNumber)
      )
    )
    .orderBy(desc(schema.cashMutations.createdAt))
    .limit(1);

  if (!mutation) {
    return { reversedAccount: null };
  }

  const account = normalizeDirectPurchaseAccount(mutation.account);
  if (account === "KAS_LACI") {
    const [openShiftCoveringMutation] = await tx
      .select({ id: schema.cashierShifts.id })
      .from(schema.cashierShifts)
      .where(
        and(
          eq(schema.cashierShifts.branchId, params.branchId),
          eq(schema.cashierShifts.isOpen, true),
          lte(schema.cashierShifts.startTime, mutation.transactionDate)
        )
      )
      .limit(1);

    if (!openShiftCoveringMutation) {
      throw new Error(params.blockedShiftMessage);
    }
  }

  await tx.delete(schema.cashMutations).where(eq(schema.cashMutations.id, mutation.id));
  return { reversedAccount: account };
}

export interface DrawerBalanceSummary {
  branchId: string;
  isShiftOpen: boolean;
  shiftId: string | null;
  shiftName: string | null;
  cashierName: string | null;
  expectedCash: number;
  startTime: string | null;
}

export async function getBranchDrawerBalance(
  branchId: string,
  tenantId?: string
): Promise<DrawerBalanceSummary> {
  if (!isUuid(branchId)) {
    return {
      branchId,
      isShiftOpen: false,
      shiftId: null,
      shiftName: null,
      cashierName: null,
      expectedCash: 0,
      startTime: null
    };
  }

  const active = await shiftService.getCurrentShift(branchId, tenantId);
  if (!active) {
    return {
      branchId,
      isShiftOpen: false,
      shiftId: null,
      shiftName: null,
      cashierName: null,
      expectedCash: 0,
      startTime: null
    };
  }

  return {
    branchId,
    isShiftOpen: true,
    shiftId: active.id,
    shiftName: active.shiftName || `Shift #${active.shiftNumber}`,
    cashierName: active.userName || active.userUsername || "Kasir",
    expectedCash: Math.max(0, Math.round(Number(active.expectedCash || 0))),
    startTime: active.startTime ? new Date(active.startTime).toISOString() : null
  };
}

export async function resolveDirectPurchaseSupplierId(
  tx: any,
  tenantId: string,
  supplierIdCandidate?: string | null,
  supplierNameCandidate?: string | null
): Promise<{ supplierId: string; isSystemFallback: boolean }> {
  if (isUuid(supplierIdCandidate)) {
    const [matchedById] = await tx
      .select({ id: schema.suppliers.id })
      .from(schema.suppliers)
      .where(
        and(
          eq(schema.suppliers.id, supplierIdCandidate!.trim()),
          eq(schema.suppliers.tenantId, tenantId)
        )
      )
      .limit(1);
    if (!matchedById) {
      throw new Error("Supplier yang dipilih tidak valid atau bukan milik tenant apotek aktif.");
    }
    return { supplierId: matchedById.id, isSystemFallback: false };
  }

  const trimmedName = String(supplierNameCandidate || "").trim();
  if (trimmedName) {
    const [matched] = await tx
      .select({ id: schema.suppliers.id })
      .from(schema.suppliers)
      .where(
        and(
          eq(schema.suppliers.tenantId, tenantId),
          sql`${schema.suppliers.name} ILIKE ${trimmedName}`
        )
      )
      .limit(1);
    if (matched) {
      return { supplierId: matched.id, isSystemFallback: false };
    }
  }

  const [existingSystem] = await tx
    .select({ id: schema.suppliers.id })
    .from(schema.suppliers)
    .where(
      and(
        eq(schema.suppliers.tenantId, tenantId),
        eq(schema.suppliers.code, DIRECT_SUPPLIER_CODE)
      )
    )
    .limit(1);

  if (existingSystem) {
    return { supplierId: existingSystem.id, isSystemFallback: true };
  }

  const newSupId = crypto.randomUUID();
  await tx.insert(schema.suppliers).values({
    id: newSupId,
    tenantId,
    code: DIRECT_SUPPLIER_CODE,
    name: DIRECT_SUPPLIER_NAME,
    paymentTermDays: 0,
    leadTimeDays: 0,
    isConsignment: false,
    isActive: true
  });

  return { supplierId: newSupId, isSystemFallback: true };
}

export async function recordDirectPurchaseCashOutflow(
  tx: any,
  params: {
    tenantId: string;
    branchId: string;
    invoiceNumber: string;
    grandTotal: number;
    paymentAccount: DirectPurchaseAccount;
    directVendorName?: string | null;
    notes?: string | null;
    operatorName: string;
    now: Date;
  }
): Promise<{ paymentAccount: DirectPurchaseAccount; paymentMethod: "CASH" | "TRANSFER" }> {
  const {
    tenantId,
    branchId,
    invoiceNumber,
    grandTotal,
    paymentAccount,
    directVendorName,
    notes,
    operatorName,
    now
  } = params;

  // Pastikan nomor nota unik per cabang untuk pembelian langsung agar pencocokan ref_number saat detail/void selalu 1-ke-1
  const [dupInv] = await tx
    .select({ id: schema.purchaseInvoices.id })
    .from(schema.purchaseInvoices)
    .where(
      and(
        eq(schema.purchaseInvoices.branchId, branchId),
        eq(schema.purchaseInvoices.invoiceNumber, invoiceNumber)
      )
    )
    .limit(1);

  if (dupInv) {
    throw new Error(
      `Nomor nota "${invoiceNumber}" sudah digunakan di cabang ini. Gunakan nomor nota yang berbeda.`
    );
  }

  // Validasi tegas sumber dana (khusus KAS_LACI wajib shift terbuka & saldo cukup)
  await assertCashDrawerReadyForOutflow({
    branchId,
    tenantId,
    paymentAccount,
    amount: grandTotal,
    actionLabel: "Pembelian"
  });

  const description = formatDirectPurchaseDescription({
    vendorName: directVendorName,
    notes
  });

  await tx.insert(schema.cashMutations).values({
    id: crypto.randomUUID(),
    tenantId,
    branchId,
    type: "OUT",
    category: DIRECT_PURCHASE_CATEGORY,
    account: paymentAccount,
    refNumber: invoiceNumber,
    amount: String(Math.max(0, grandTotal)),
    description,
    operator: operatorName,
    transactionDate: now
  });

  return {
    paymentAccount,
    paymentMethod: paymentAccount === "BANK_TRANSFER" ? "TRANSFER" : "CASH"
  };
}

export interface DirectPurchaseMeta {
  paymentAccount: DirectPurchaseAccount;
  paymentMethod: "CASH" | "TRANSFER";
  directVendorName?: string;
  notes?: string;
  transactionDate?: string;
}

export async function fetchDirectPurchaseMetaMap(
  invoices: Array<{ branchId: string; invoiceNumber: string; isCredit?: boolean | null }>
): Promise<Map<string, DirectPurchaseMeta>> {
  const directInvoices = invoices.filter((inv) => inv.isCredit === false);
  const map = new Map<string, DirectPurchaseMeta>();
  if (directInvoices.length === 0) return map;

  const refNumbers = Array.from(new Set(directInvoices.map((inv) => inv.invoiceNumber).filter(Boolean)));
  const branchIds = Array.from(new Set(directInvoices.map((inv) => inv.branchId).filter(Boolean)));
  if (refNumbers.length === 0 || branchIds.length === 0) return map;

  const mutations = await db
    .select({
      branchId: schema.cashMutations.branchId,
      refNumber: schema.cashMutations.refNumber,
      account: schema.cashMutations.account,
      description: schema.cashMutations.description,
      transactionDate: schema.cashMutations.transactionDate
    })
    .from(schema.cashMutations)
    .where(
      and(
        eq(schema.cashMutations.category, DIRECT_PURCHASE_CATEGORY),
        inArray(schema.cashMutations.branchId, branchIds),
        inArray(schema.cashMutations.refNumber, refNumbers)
      )
    )
    .orderBy(desc(schema.cashMutations.createdAt));

  for (const m of mutations) {
    const key = `${m.branchId}::${m.refNumber}`;
    if (map.has(key)) continue;
    const acc = normalizeDirectPurchaseAccount(m.account);
    const parsed = parseDirectPurchaseDescription(m.description);
    map.set(key, {
      paymentAccount: acc,
      paymentMethod: acc === "BANK_TRANSFER" ? "TRANSFER" : "CASH",
      directVendorName: parsed.vendorName,
      notes: parsed.notes,
      transactionDate: m.transactionDate ? new Date(m.transactionDate).toISOString() : undefined
    });
  }

  return map;
}

export async function reverseDirectPurchaseCashOnVoid(
  tx: any,
  invoice: { id: string; branchId: string; invoiceNumber: string; isCredit: boolean }
): Promise<{ reversedAccount: DirectPurchaseAccount | null }> {
  if (invoice.isCredit !== false) {
    return { reversedAccount: null };
  }

  return await reverseCashOutflowMutationOnVoid(tx, {
    branchId: invoice.branchId,
    category: DIRECT_PURCHASE_CATEGORY,
    refNumber: invoice.invoiceNumber,
    blockedShiftMessage:
      "Pembelian langsung via Kas Laci Kasir tidak dapat dibatalkan karena shift kasir saat transaksi sudah ditutup."
  });
}
