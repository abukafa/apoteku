import type { SalesSummary } from "./types";

export function parseDateSafe(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (ymdMatch) {
    const [, y, m, d, hh = "0", mm = "0", ss = "0"] = ymdMatch;
    return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isSameLocalDay(date: Date | null, ref: Date): boolean {
  if (!date) return false;
  return (
    date.getFullYear() === ref.getFullYear() &&
    date.getMonth() === ref.getMonth() &&
    date.getDate() === ref.getDate()
  );
}

export function isSameLocalMonth(date: Date | null, ref: Date): boolean {
  if (!date) return false;
  return date.getFullYear() === ref.getFullYear() && date.getMonth() === ref.getMonth();
}

export function mergeOfflineSalesWithSnapshot(localRows: any[], snapshotRows: any[]): any[] {
  const pendingInvoices = new Set(localRows.map((x) => x.invoiceNo || x.invoiceNumber));
  return [
    ...localRows,
    ...snapshotRows.filter((s: any) => !pendingInvoices.has(s.invoiceNo || s.invoiceNumber))
  ].sort((a, b) =>
    String(b.transactionTime || b.createdAt || "").localeCompare(
      String(a.transactionTime || a.createdAt || "")
    )
  );
}

export function computeSalesSummary(
  rows: any[],
  options: { now?: Date; serverCashInDrawer?: number; isOffline?: boolean } = {}
): SalesSummary {
  const now = options.now ?? new Date();
  const validSales = rows.filter(
    (s) => s.status !== "VOID" && s.status !== "HOLD" && s.status !== "DRAFT"
  );
  const todaySales = validSales.filter((s) =>
    isSameLocalDay(parseDateSafe(s.transactionTime || s.createdAt), now)
  );
  const monthSales = options.isOffline
    ? validSales
    : validSales.filter((s) =>
        isSameLocalMonth(parseDateSafe(s.transactionTime || s.createdAt), now)
      );

  const totalSalesToday = todaySales.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
  const totalSalesMonth = monthSales.reduce((acc, c) => acc + (Number(c.grandTotal) || 0), 0);
  const totalPrescriptions = todaySales.filter((s) => s.transactionType === "RESEP").length;
  const unpaidReceivables = validSales
    .filter((s) => s.paymentMethod === "TEMPO" || s.paymentStatus !== "PAID")
    .reduce(
      (acc, c) => acc + Math.max(0, (Number(c.grandTotal) || 0) - (Number(c.paidAmount) || 0)),
      0
    );

  const netCashSalesToday = todaySales.reduce((acc, cur) => {
    if (options.isOffline) {
      if (cur.paymentMethod !== "CASH") return acc;
    } else if (
      cur.paymentMethod === "QRIS" ||
      cur.paymentMethod === "TRANSFER" ||
      cur.paymentMethod === "DEBIT"
    ) {
      return acc;
    }
    return acc + Math.max(0, (Number(cur.paidAmount) || 0) - (Number(cur.changeAmount) || 0));
  }, 0);

  return {
    totalSalesToday,
    transactionsToday: todaySales.length,
    totalPrescriptions,
    unpaidReceivables,
    totalSalesMonth,
    averageBasketSize:
      monthSales.length > 0 ? Math.round(totalSalesMonth / monthSales.length) : 0,
    cashInDrawer:
      options.serverCashInDrawer !== undefined ? options.serverCashInDrawer : netCashSalesToday
  };
}
