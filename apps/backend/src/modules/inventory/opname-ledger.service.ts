import { db, schema } from "@apoteku/db";
import { and, desc, eq } from "drizzle-orm";
import { resolveOpnameBranchId } from "./opname-read.service.js";

/**
 * Mengambil informasi IP LAN lokal untuk keperluan generasi QR Code Scanner SO Kilat di HP.
 */
export async function getQuickCountNetworkInfo() {
  const os = await import("node:os");
  const ifaces = os.networkInterfaces();
  const candidates: { name: string; address: string }[] = [];

  for (const name of Object.keys(ifaces)) {
    const lower = name.toLowerCase();
    if (
      lower.includes("vmware") ||
      lower.includes("virtualbox") ||
      lower.includes("vethernet") ||
      lower.includes("loopback") ||
      lower.includes("wsl") ||
      lower.includes("docker")
    ) {
      continue;
    }
    for (const iface of ifaces[name] || []) {
      if (iface.family === "IPv4" && !iface.internal) {
        candidates.push({ name, address: iface.address });
      }
    }
  }

  candidates.sort((a, b) => {
    const aScore = a.name.toLowerCase().includes("wi-fi") || a.name.toLowerCase().includes("ethernet") ? 1 : 2;
    const bScore = b.name.toLowerCase().includes("wi-fi") || b.name.toLowerCase().includes("ethernet") ? 1 : 2;
    return aScore - bScore;
  });

  const primaryIp = candidates[0]?.address || "127.0.0.1";
  const configuredUrl = (process.env.APP_URL || process.env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  return {
    configuredUrl: configuredUrl || null,
    primaryIp,
    interfaces: candidates
  };
}

function classifyLedgerMutationType(rawType: string, notes: string): string {
  if (rawType === "PURCHASE_RECEIPT") return "PEMBELIAN";
  if (rawType === "PURCHASE_VOID") return "VOID_BELI";
  if (rawType === "CONSIGNMENT_IN") return "KONSINYASI";
  if (rawType === "POS_SALE") return notes.toLowerCase().includes("resep") ? "RESEP_DOKTER" : "PENJUALAN";
  if (rawType === "TRANSFER_OUT") return "PENGIRIMAN_CABANG";
  if (rawType === "TRANSFER_IN") return "PENERIMAAN_CABANG";
  if (rawType === "ADJUSTMENT") {
    const lower = notes.toLowerCase();
    if (lower.includes("retur pembelian") || lower.includes("ret-bl")) return "RETUR_BELI";
    if (lower.includes("retur penjualan") || lower.includes("ret-jl")) return "RETUR_JUAL";
    return "OPNAME";
  }
  if (rawType === "DEFICIT_OVERSELL") return "DEFICIT_OVERSELL";
  if (rawType === "STOCK_SWAP_IN") return "TUKAR_STOK_MASUK";
  if (rawType === "STOCK_SWAP_OUT") return "TUKAR_STOK_KELUAR";
  if (rawType === "RECONCILIATION_OFFSET") return "REKONSILIASI";
  return "MUTASI";
}

/**
 * Mengambil kartu stok (stock ledger) terisolasi per tenant & cabang.
 */
export async function getStockLedger(params: {
  tenantId: string;
  branchId?: string;
  assignedBranchId?: string | null;
  productId?: string;
  limit?: number;
}) {
  const resolvedBranch = await resolveOpnameBranchId(params.branchId, params.tenantId, params.assignedBranchId);
  const limit = params.limit || 500;

  const conditions = [eq(schema.stockLedger.tenantId, params.tenantId)];
  if (resolvedBranch) conditions.push(eq(schema.stockLedger.branchId, resolvedBranch));
  if (params.productId) conditions.push(eq(schema.stockLedger.productId, params.productId));

  const rowsDesc = await db
    .select({
      id: schema.stockLedger.id,
      createdAt: schema.stockLedger.createdAt,
      branchId: schema.stockLedger.branchId,
      branchName: schema.branches.name,
      productId: schema.stockLedger.productId,
      productName: schema.products.name,
      sku: schema.products.sku,
      baseUnit: schema.products.baseUnit,
      batchId: schema.stockLedger.batchId,
      batchNumber: schema.productBatches.batchNo,
      expiryDate: schema.productBatches.expiredDate,
      mutationType: schema.stockLedger.mutationType,
      quantityBase: schema.stockLedger.quantityBase,
      referenceId: schema.stockLedger.referenceId,
      notes: schema.stockLedger.notes,
      createdBy: schema.stockLedger.createdBy,
      operatorName: schema.users.fullName
    })
    .from(schema.stockLedger)
    .leftJoin(schema.products, eq(schema.stockLedger.productId, schema.products.id))
    .leftJoin(schema.branches, eq(schema.stockLedger.branchId, schema.branches.id))
    .leftJoin(schema.productBatches, eq(schema.stockLedger.batchId, schema.productBatches.id))
    .leftJoin(schema.users, eq(schema.stockLedger.createdBy, schema.users.id))
    .where(and(...conditions))
    .orderBy(desc(schema.stockLedger.createdAt))
    .limit(limit);

  return [...rowsDesc].reverse().map((r) => {
    const qty = Number(r.quantityBase || 0);
    const notes = r.notes || "";
    const refMatch = notes.match(
      /\b(FP-[0-9A-Za-z-]+|INV\/[0-9A-Za-z\/-]+|RSP-[0-9A-Za-z-]+|RKB-[0-9A-Za-z-]+|KSN-[0-9A-Za-z-]+|OPN-[0-9A-Za-z-]+|SOK-[0-9A-Za-z-]+|ADJ-[0-9A-Za-z-]+|RET-[0-9A-Za-z-]+)\b/
    );
    const refNumber = refMatch ? refMatch[1] : r.referenceId ? r.referenceId.slice(0, 13) : "REF-MUTASI";

    const d = new Date(r.createdAt);
    const date =
      d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) +
      ", " +
      d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

    return {
      id: r.id,
      productId: r.productId,
      productName: r.productName,
      sku: r.sku,
      branchId: r.branchId,
      branchName: r.branchName,
      date,
      rawDate: r.createdAt,
      refNumber,
      type: classifyLedgerMutationType(r.mutationType, notes),
      rawMutationType: r.mutationType,
      batch: r.batchNumber || "-",
      expiryDate: r.expiryDate || "-",
      qtyIn: qty > 0 ? qty : 0,
      qtyOut: qty < 0 ? Math.abs(qty) : 0,
      qtyChange: qty,
      unit: r.baseUnit || "PCS",
      notes,
      operator: r.operatorName || "Petugas Apotek"
    };
  });
}
