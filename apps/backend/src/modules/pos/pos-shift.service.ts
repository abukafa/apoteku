import { db, schema } from "@apoteku/db";
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import {
  calculateCashierShiftReconciliation,
  formatBranchShiftLabel,
  resolveShiftName
} from "@apoteku/core";
import { branchShiftService } from "../shift/branch-shift.service.js";
import {
  assertBranchBelongsToTenant,
  requireTenantId,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";

/**
 * Menghitung agregasi penjualan tunai/non-tunai, retur tunai, mutasi kas laci,
 * dan selisih rekonsiliasi secara seragam untuk active-shift maupun close-shift.
 */
async function computeShiftCashMetrics(
  tenantId: string,
  shift: {
    id: string;
    branchId: string;
    startTime: Date;
    initialCash: string | number;
  },
  actualCash = 0
) {
  const sales = await db
    .select({
      paymentMethod: schema.salesTransactions.paymentMethod,
      grandTotal: schema.salesTransactions.grandTotal,
      paidAmount: schema.salesTransactions.paidAmount,
      changeAmount: schema.salesTransactions.changeAmount
    })
    .from(schema.salesTransactions)
    .where(
      and(
        eq(schema.salesTransactions.tenantId, tenantId),
        or(
          eq(schema.salesTransactions.cashierShiftId, shift.id),
          and(
            eq(schema.salesTransactions.branchId, shift.branchId),
            gte(schema.salesTransactions.createdAt, shift.startTime)
          )
        )
      )
    );

  let cashSales = 0;
  let nonCashSales = 0;
  let qrisSales = 0;

  for (const s of sales) {
    const netCash = Math.max(0, Number(s.paidAmount) - Number(s.changeAmount));
    const total = Number(s.grandTotal);

    if (s.paymentMethod === "CASH") {
      cashSales += netCash > 0 ? netCash : total;
    } else if (s.paymentMethod === "TEMPO") {
      // Uang muka (DP tunai) masuk ke kas laci, sisa piutang ke non-cash
      if (netCash > 0) {
        cashSales += netCash;
      }
      const remainingDebt = Math.max(0, total - netCash);
      if (remainingDebt > 0) {
        nonCashSales += remainingDebt;
      }
    } else {
      nonCashSales += total;
      if (s.paymentMethod === "QRIS") {
        qrisSales += total;
      }
    }
  }

  const [refundsAgg] = await db
    .select({
      totalCashRefunds: sql<number>`COALESCE(SUM(${schema.customerReturns.refundAmount}), 0)::numeric`
    })
    .from(schema.customerReturns)
    .where(
      and(
        eq(schema.customerReturns.tenantId, tenantId),
        eq(schema.customerReturns.branchId, shift.branchId),
        eq(schema.customerReturns.compensationType, "REFUND_TUNAI"),
        eq(schema.customerReturns.status, "APPROVED"),
        or(
          eq(schema.customerReturns.cashierShiftId, shift.id),
          gte(schema.customerReturns.createdAt, shift.startTime)
        )
      )
    );

  const [mutationsAgg] = await db
    .select({
      cashIn: sql<number>`COALESCE(SUM(CASE WHEN ${schema.cashMutations.type} = 'IN' THEN ${schema.cashMutations.amount} ELSE 0 END), 0)::numeric`,
      cashOut: sql<number>`COALESCE(SUM(CASE WHEN ${schema.cashMutations.type} = 'OUT' THEN ${schema.cashMutations.amount} ELSE 0 END), 0)::numeric`
    })
    .from(schema.cashMutations)
    .where(
      and(
        eq(schema.cashMutations.tenantId, tenantId),
        eq(schema.cashMutations.branchId, shift.branchId),
        eq(schema.cashMutations.account, "KAS_LACI"),
        sql`${schema.cashMutations.category} != 'RETUR_PENJUALAN'`,
        gte(schema.cashMutations.transactionDate, shift.startTime)
      )
    );

  const pettyCashIn = Number(mutationsAgg?.cashIn || 0);
  const pettyCashOut = Number(mutationsAgg?.cashOut || 0);
  const cashRefunds = Number(refundsAgg?.totalCashRefunds || 0);
  const initialCash = Number(shift.initialCash);
  const reconciliation = calculateCashierShiftReconciliation({
    initialCash,
    cashSales,
    actualCash,
    cashRefunds,
    pettyCashIn,
    pettyCashOut
  });

  return {
    initialCash,
    cashSales,
    nonCashSales,
    qrisSales,
    cashRefunds,
    pettyCashIn,
    pettyCashOut,
    expectedCash: reconciliation.expectedCash,
    cashDifference: reconciliation.cashDifference,
    totalSales: cashSales + nonCashSales
  };
}

/**
 * Mengambil Shift Kasir Aktif & Rekap Penjualan Shift Tersebut.
 */
export async function getActivePosShift(tenantId: string, branchId: string) {
  try {
    const validTenantId = requireTenantId(tenantId, "getActiveShift");
    const resolvedBranch = await resolveBranchInTenant(db, validTenantId, branchId);
    const targetBranch = resolvedBranch.id;

    const shiftRows = await db
      .select()
      .from(schema.cashierShifts)
      .where(
        and(
          eq(schema.cashierShifts.tenantId, validTenantId),
          eq(schema.cashierShifts.branchId, targetBranch),
          eq(schema.cashierShifts.isOpen, true)
        )
      )
      .limit(1);

    if (shiftRows.length === 0) {
      let lastClosedShift = null;
      try {
        const [lastClosed] = await db
          .select({
            id: schema.cashierShifts.id,
            shiftNumber: schema.cashierShifts.shiftNumber,
            endTime: schema.cashierShifts.endTime,
            actualCash: schema.cashierShifts.actualCash,
            expectedCash: schema.cashierShifts.expectedCash,
            notes: schema.cashierShifts.notes,
            userName: schema.users.fullName
          })
          .from(schema.cashierShifts)
          .leftJoin(schema.users, eq(schema.cashierShifts.userId, schema.users.id))
          .where(
            and(
              eq(schema.cashierShifts.tenantId, validTenantId),
              eq(schema.cashierShifts.branchId, targetBranch),
              eq(schema.cashierShifts.isOpen, false)
            )
          )
          .orderBy(desc(schema.cashierShifts.endTime))
          .limit(1);
        if (lastClosed) lastClosedShift = lastClosed;
      } catch (_) {}

      return {
        success: true,
        shift: null,
        lastClosedShift
      };
    }

    const shift = shiftRows[0];
    const metrics = await computeShiftCashMetrics(validTenantId, shift, 0);
    const shiftName = resolveShiftName(shift.shiftNumber, shift.notes, shift.shiftName);

    return {
      success: true,
      shift: {
        id: shift.id,
        branchId: shift.branchId,
        branchShiftId: shift.branchShiftId || undefined,
        userId: shift.userId,
        shiftNumber: shift.shiftNumber,
        shiftName,
        startTime: shift.startTime.toISOString(),
        initialCash: metrics.initialCash,
        startingCash: metrics.initialCash,
        cashSales: metrics.cashSales,
        currentCashSales: metrics.cashSales,
        qrisSales: metrics.qrisSales,
        nonCashSales: metrics.nonCashSales,
        currentNonCashSales: metrics.nonCashSales,
        totalSales: metrics.totalSales,
        currentTotalSales: metrics.totalSales,
        cashRefunds: metrics.cashRefunds,
        currentCashRefunds: metrics.cashRefunds,
        pettyCashOut: metrics.pettyCashOut,
        pettyCashIn: metrics.pettyCashIn,
        expectedCash: metrics.expectedCash,
        isOpen: shift.isOpen,
        notes: shift.notes
      }
    };
  } catch (err: any) {
    console.error("[PosService] getActiveShift error:", err);
    return { success: false, error: err?.message, shift: null };
  }
}

/**
 * Buka Shift Kasir Baru.
 */
export async function openPosShift(
  tenantId: string,
  branchId: string,
  userId: string,
  initialCash: number,
  shiftNumber = 1,
  notes?: string,
  branchShiftId?: string,
  shiftNameInput?: string
) {
  try {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
    const existing = await db
      .select()
      .from(schema.cashierShifts)
      .where(
        and(
          eq(schema.cashierShifts.tenantId, tenantId),
          eq(schema.cashierShifts.branchId, branchId),
          eq(schema.cashierShifts.isOpen, true)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const shift = existing[0];
      const shiftName = resolveShiftName(shift.shiftNumber, shift.notes, shift.shiftName);
      return {
        success: true,
        message: "Shift aktif sudah dibuka sebelumnya",
        shift: {
          id: shift.id,
          branchId: shift.branchId,
          branchShiftId: shift.branchShiftId || undefined,
          userId: shift.userId,
          shiftNumber: shift.shiftNumber,
          shiftName,
          startTime: shift.startTime.toISOString(),
          initialCash: Number(shift.initialCash),
          startingCash: Number(shift.initialCash),
          isOpen: shift.isOpen
        }
      };
    }

    const activeBranchShifts = await branchShiftService.listByBranch(branchId, true, tenantId);
    if (activeBranchShifts.length === 0) {
      return {
        success: false,
        error:
          "Cabang ini belum memiliki jadwal shift aktif. Silakan atur jadwal shift di Pengaturan → Daftar Cabang terlebih dahulu."
      };
    }

    const trimmedBranchShiftId = (branchShiftId || "").trim();
    if (!trimmedBranchShiftId) {
      return {
        success: false,
        error: "Silakan pilih jadwal shift cabang terlebih dahulu."
      };
    }

    const matchedShift = activeBranchShifts.find((s) => s.id === trimmedBranchShiftId);
    if (!matchedShift) {
      return {
        success: false,
        error: "Jadwal shift yang dipilih tidak valid atau sudah tidak aktif di cabang ini."
      };
    }

    const resolvedLabel = (shiftNameInput || "").trim() || formatBranchShiftLabel(matchedShift);
    const resolvedShiftNumber = matchedShift.sortOrder || shiftNumber || 1;

    const [newShift] = await db
      .insert(schema.cashierShifts)
      .values({
        tenantId,
        branchId,
        branchShiftId: matchedShift.id,
        shiftName: resolvedLabel,
        userId,
        shiftNumber: resolvedShiftNumber,
        initialCash: String(initialCash),
        expectedCash: String(initialCash),
        actualCash: "0",
        cashDifference: "0",
        totalNonCash: "0",
        totalSales: "0",
        notes: notes || null,
        isOpen: true
      })
      .returning();

    const shiftName = resolveShiftName(newShift.shiftNumber, newShift.notes, newShift.shiftName);

    return {
      success: true,
      shift: {
        id: newShift.id,
        branchId: newShift.branchId,
        branchShiftId: newShift.branchShiftId || undefined,
        userId: newShift.userId,
        shiftNumber: newShift.shiftNumber,
        shiftName,
        startTime: newShift.startTime.toISOString(),
        initialCash: Number(newShift.initialCash),
        startingCash: Number(newShift.initialCash),
        isOpen: newShift.isOpen,
        notes: newShift.notes
      }
    };
  } catch (err: any) {
    console.error("[PosService] openShift error:", err);
    return { success: false, error: err?.message };
  }
}

/**
 * Tutup Shift Kasir & Rekonsiliasi Kas Laci.
 */
export async function closePosShift(
  tenantId: string,
  shiftId: string,
  actualCash: number,
  notes?: string
) {
  try {
    const shiftRows = await db
      .select()
      .from(schema.cashierShifts)
      .where(
        and(
          eq(schema.cashierShifts.id, shiftId),
          eq(schema.cashierShifts.tenantId, tenantId)
        )
      )
      .limit(1);

    if (shiftRows.length === 0) {
      return { success: false, error: "Shift tidak ditemukan" };
    }

    const shift = shiftRows[0];
    const metrics = await computeShiftCashMetrics(tenantId, shift, actualCash);
    const endTime = new Date();

    await db
      .update(schema.cashierShifts)
      .set({
        endTime,
        expectedCash: String(metrics.expectedCash),
        actualCash: String(actualCash),
        cashDifference: String(metrics.cashDifference),
        totalNonCash: String(metrics.nonCashSales),
        totalSales: String(metrics.totalSales),
        notes: notes || shift.notes,
        isOpen: false
      })
      .where(and(eq(schema.cashierShifts.id, shift.id), eq(schema.cashierShifts.tenantId, tenantId)));

    return {
      success: true,
      summary: {
        shiftId: shift.id,
        startTime: shift.startTime.toISOString(),
        endTime: endTime.toISOString(),
        initialCash: metrics.initialCash,
        cashSales: metrics.cashSales,
        nonCashSales: metrics.nonCashSales,
        totalSales: metrics.totalSales,
        expectedCash: metrics.expectedCash,
        actualCash,
        cashDifference: metrics.cashDifference,
        notes: notes || shift.notes
      }
    };
  } catch (err: any) {
    console.error("[PosService] closeShift error:", err);
    return { success: false, error: err?.message };
  }
}
