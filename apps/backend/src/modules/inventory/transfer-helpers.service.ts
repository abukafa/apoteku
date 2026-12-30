import { db, schema } from "@apoteku/db";
import { eq, and, asc, sql, inArray, or, isNull, desc } from "drizzle-orm";
import { requireTenantId, resolveActorUserIdForTenant } from "../auth/tenant-scope.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTransferUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val.trim()));
}

export function roundTransferQty(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export interface CreateTransferItemPayload {
  productId: string;
  productName?: string;
  batchId?: string;
  batchNumber?: string;
  expiryDate?: string;
  locationId?: string;
  qty: number;
  unit?: string;
}

export interface CreateTransferPayload {
  tenantId?: string;
  userId?: string;
  transferNumber?: string;
  fromBranchId: string;
  toBranchId: string;
  courierName?: string;
  operator?: string;
  notes?: string;
  status?: "REQUESTED" | "IN_TRANSIT";
  items: CreateTransferItemPayload[];
}

export interface ReceiveTransferItemPayload {
  lineNo: number;
  qtyReceived: number;
  discrepancyReason?: string;
}

export interface ReceiveTransferPayload {
  transferId: string;
  tenantId?: string;
  userId?: string;
  receivedBy?: string;
  receiptNotes?: string;
  items: ReceiveTransferItemPayload[];
}

export async function resolveTransferTenantId(txOrDb: any, candidate?: string): Promise<string> {
  const tenantId = requireTenantId(candidate, "transfer stok");
  const [found] = await txOrDb
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);
  if (!found) throw new Error("Tenant aktif tidak ditemukan di database");
  return found.id;
}

export async function resolveTransferBranch(
  txOrDb: any,
  tenantId: string,
  branchKey: string
): Promise<{ id: string; name: string; code: string }> {
  const clean = (branchKey || "").trim();
  if (!clean) {
    throw new Error("ID cabang tidak boleh kosong");
  }

  if (isTransferUuid(clean)) {
    const [found] = await txOrDb
      .select({
        id: schema.branches.id,
        name: schema.branches.name,
        code: schema.branches.code
      })
      .from(schema.branches)
      .where(and(eq(schema.branches.id, clean), eq(schema.branches.tenantId, tenantId)))
      .limit(1);
    if (found) return found;
  }

  const [byCode] = await txOrDb
    .select({
      id: schema.branches.id,
      name: schema.branches.name,
      code: schema.branches.code
    })
    .from(schema.branches)
    .where(
      and(
        eq(schema.branches.tenantId, tenantId),
        eq(sql`LOWER(${schema.branches.code})`, clean.toLowerCase())
      )
    )
    .limit(1);

  if (byCode) return byCode;

  throw new Error(`Cabang "${branchKey}" tidak ditemukan`);
}

export async function resolveOptionalTransferBranchId(
  txOrDb: any,
  tenantId: string,
  branchKey?: string
): Promise<string | undefined> {
  const clean = (branchKey || "").trim();
  if (!clean || clean === "ALL") return undefined;
  try {
    const branch = await resolveTransferBranch(txOrDb, tenantId, clean);
    return branch.id;
  } catch {
    return undefined;
  }
}

export async function resolveTransferUser(
  txOrDb: any,
  tenantId: string,
  candidateUserId?: string,
  candidateName?: string
): Promise<{ id: string; fullName: string }> {
  if (isTransferUuid(candidateUserId)) {
    const [u] = await txOrDb
      .select({ id: schema.users.id, fullName: schema.users.fullName })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.id, candidateUserId.trim()),
          or(eq(schema.users.tenantId, tenantId), isNull(schema.users.tenantId))
        )
      )
      .limit(1);
    if (u) return u;
  }

  if (candidateName && candidateName.trim()) {
    const [uByName] = await txOrDb
      .select({ id: schema.users.id, fullName: schema.users.fullName })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.tenantId, tenantId),
          eq(sql`LOWER(${schema.users.fullName})`, candidateName.trim().toLowerCase())
        )
      )
      .limit(1);
    if (uByName) return uByName;
  }

  const fallbackId = await resolveActorUserIdForTenant(txOrDb, undefined, tenantId);
  if (fallbackId) {
    const [firstUser] = await txOrDb
      .select({ id: schema.users.id, fullName: schema.users.fullName })
      .from(schema.users)
      .where(eq(schema.users.id, fallbackId))
      .limit(1);
    if (firstUser) {
      return {
        id: firstUser.id,
        fullName: candidateName?.trim() || firstUser.fullName
      };
    }
  }

  throw new Error("Identitas petugas tenant tidak ditemukan");
}

export async function getDefaultTransferLocation(
  txOrDb: any,
  branchId: string,
  tenantId: string
): Promise<string> {
  const [loc] = await txOrDb
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(
      and(
        eq(schema.inventoryLocations.branchId, branchId),
        eq(schema.inventoryLocations.isDefault, true)
      )
    )
    .limit(1);

  if (loc) return loc.id;

  const [anyLoc] = await txOrDb
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(eq(schema.inventoryLocations.branchId, branchId))
    .limit(1);

  if (anyLoc) return anyLoc.id;

  const newLocId = crypto.randomUUID();
  await txOrDb.insert(schema.inventoryLocations).values({
    id: newLocId,
    tenantId,
    branchId,
    code: "DEPO-UTAMA",
    name: "Etalase Depo Utama",
    isDefault: true,
    isActive: true
  });
  return newLocId;
}

export async function getOrCreateTransferBatch(
  txOrDb: any,
  productId: string,
  batchNo: string,
  tenantId: string,
  expiryDate?: string | null
): Promise<string> {
  const cleanBatchNo = (batchNo || "NON-BATCH").trim().toUpperCase();
  const rawExp = String(expiryDate || "").trim();
  const expDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;

  const [existing] = await txOrDb
    .select({ id: schema.productBatches.id })
    .from(schema.productBatches)
    .where(
      and(
        eq(schema.productBatches.tenantId, tenantId),
        eq(schema.productBatches.productId, productId),
        eq(schema.productBatches.batchNo, cleanBatchNo)
      )
    )
    .limit(1);

  if (existing) return existing.id;

  const newBatchId = crypto.randomUUID();
  await txOrDb.insert(schema.productBatches).values({
    id: newBatchId,
    tenantId,
    productId,
    batchNo: cleanBatchNo,
    expiredDate: expDate
  });
  return newBatchId;
}

export async function formatTransferDocs(transferRows: any[]) {
  if (transferRows.length === 0) return [];

  const transferIds = transferRows.map((t) => t.id);

  const allItems = await db
    .select({
      id: schema.stockTransferItems.id,
      transferId: schema.stockTransferItems.transferId,
      lineNo: schema.stockTransferItems.lineNo,
      productId: schema.stockTransferItems.productId,
      productName: schema.products.name,
      sku: schema.products.sku,
      batchId: schema.stockTransferItems.batchId,
      batchNumber: schema.productBatches.batchNo,
      expiryDate: schema.productBatches.expiredDate,
      qty: schema.stockTransferItems.qtySentBase,
      receivedQty: schema.stockTransferItems.qtyReceivedBase,
      discrepancyQty: schema.stockTransferItems.discrepancyQtyBase,
      discrepancyReason: schema.stockTransferItems.discrepancyReason,
      costPerUnit: schema.stockTransferItems.costPerUnit,
      referenceBuyPriceBase: schema.products.referenceBuyPriceBase,
      unit: schema.products.baseUnit
    })
    .from(schema.stockTransferItems)
    .leftJoin(schema.products, eq(schema.stockTransferItems.productId, schema.products.id))
    .leftJoin(schema.productBatches, eq(schema.stockTransferItems.batchId, schema.productBatches.id))
    .where(inArray(schema.stockTransferItems.transferId, transferIds))
    .orderBy(schema.stockTransferItems.lineNo);

  const itemProductIds = Array.from(new Set(allItems.map((i) => i.productId).filter(Boolean)));
  const unitsByProduct = new Map<
    string,
    Array<{ unitName: string; conversionFactor: number; isBaseUnit: boolean }>
  >();

  if (itemProductIds.length > 0) {
    const unitRows = await db
      .select({
        productId: schema.productUnits.productId,
        unitName: schema.productUnits.unitName,
        conversionFactor: schema.productUnits.conversionFactor,
        isBaseUnit: schema.productUnits.isBaseUnit
      })
      .from(schema.productUnits)
      .where(inArray(schema.productUnits.productId, itemProductIds))
      .orderBy(asc(schema.productUnits.conversionFactor));

    for (const u of unitRows) {
      const list = unitsByProduct.get(u.productId) || [];
      list.push({
        unitName: String(u.unitName || "").trim().toUpperCase(),
        conversionFactor: Math.max(1, Number(u.conversionFactor || 1)),
        isBaseUnit: Boolean(u.isBaseUnit)
      });
      unitsByProduct.set(u.productId, list);
    }
  }

  return transferRows.map((t) => {
    const items = allItems.filter((i) => i.transferId === t.id);
    const normalizedStatus = (t.status === "DISPATCHED" ? "IN_TRANSIT" : t.status) as
      | "REQUESTED"
      | "IN_TRANSIT"
      | "RECEIVED"
      | "RECEIVED_DISCREPANCY";
    const isReceived =
      normalizedStatus === "RECEIVED" || normalizedStatus === "RECEIVED_DISCREPANCY";
    const rtbNo = isReceived ? `RTB-${t.transferNumber.replace(/^(RKB|SJL)[-/]/, "")}` : undefined;

    const dateStr = t.transferDate ? new Date(t.transferDate).toISOString() : "";
    const recDateStr = t.receivedDate ? new Date(t.receivedDate).toISOString() : undefined;

    const formattedItems = items.map((it) => {
      const baseUnit = String(it.unit || "PCS").trim().toUpperCase();
      const prodUnits = unitsByProduct.get(it.productId) || [
        { unitName: baseUnit, conversionFactor: 1, isBaseUnit: true }
      ];
      const qty = Number(it.qty);
      const receivedQty = it.receivedQty !== null ? Number(it.receivedQty) : undefined;
      const costPerUnit =
        Number(it.costPerUnit || 0) || Number(it.referenceBuyPriceBase || 0);
      const subtotal = Math.round(qty * costPerUnit * 100) / 100;
      const receivedSubtotal =
        receivedQty !== undefined
          ? Math.round(receivedQty * costPerUnit * 100) / 100
          : undefined;
      return {
        lineNo: it.lineNo,
        productId: it.productId,
        productName: it.productName || "Obat",
        sku: it.sku || "",
        batchId: it.batchId,
        batchNumber: it.batchNumber || "BATCH-REG",
        expiryDate: it.expiryDate || null,
        qty,
        receivedQty,
        discrepancyQty: Number(it.discrepancyQty || 0),
        discrepancyReason: it.discrepancyReason || undefined,
        costPerUnit,
        subtotal,
        receivedSubtotal,
        unit: baseUnit,
        units: prodUnits,
        status: normalizedStatus
      };
    });

    const totalValue =
      Math.round(
        formattedItems.reduce((sum, item) => sum + Number(item.subtotal || 0), 0) * 100
      ) / 100;
    const totalReceivedValue = isReceived
      ? Math.round(
          formattedItems.reduce(
            (sum, item) => sum + Number(item.receivedSubtotal ?? item.subtotal ?? 0),
            0
          ) * 100
        ) / 100
      : undefined;

    return {
      id: t.id,
      transferNumber: t.transferNumber,
      receiptNumber: rtbNo,
      fromBranchId: t.fromBranchId,
      fromBranchName: t.fromBranchName || "Cabang Asal",
      toBranchId: t.toBranchId,
      toBranchName: t.toBranchName || "Cabang Tujuan",
      transferDate: dateStr,
      receivedDate: recDateStr,
      courierName: t.courierName || "",
      operator: t.shipperName || "Petugas Pengirim",
      receivedBy: isReceived ? t.receiverName || "Petugas Penerima" : undefined,
      status: normalizedStatus,
      notes: t.notes || "",
      receiptNotes: t.receiptNotes || "",
      totalValue,
      totalReceivedValue,
      items: formattedItems
    };
  });
}

export async function queryTransferHeaders(conditions: any[], limit: number) {
  const fromBranches = db
    .select({ id: schema.branches.id, name: schema.branches.name })
    .from(schema.branches)
    .as("from_branches");

  const toBranches = db
    .select({ id: schema.branches.id, name: schema.branches.name })
    .from(schema.branches)
    .as("to_branches");

  const shipperUsers = db
    .select({ id: schema.users.id, fullName: schema.users.fullName })
    .from(schema.users)
    .as("shipper_users");

  const receiverUsers = db
    .select({ id: schema.users.id, fullName: schema.users.fullName })
    .from(schema.users)
    .as("receiver_users");

  return db
    .select({
      id: schema.stockTransfers.id,
      transferNumber: schema.stockTransfers.transferNumber,
      fromBranchId: schema.stockTransfers.sourceBranchId,
      fromBranchName: fromBranches.name,
      toBranchId: schema.stockTransfers.destBranchId,
      toBranchName: toBranches.name,
      transferDate: schema.stockTransfers.shippedAt,
      receivedDate: schema.stockTransfers.receivedAt,
      courierName: schema.stockTransfers.trackingCourier,
      shipperName: shipperUsers.fullName,
      receiverName: receiverUsers.fullName,
      status: schema.stockTransfers.status,
      notes: schema.stockTransfers.notes,
      receiptNotes: schema.stockTransfers.receiptNotes
    })
    .from(schema.stockTransfers)
    .leftJoin(fromBranches, eq(schema.stockTransfers.sourceBranchId, fromBranches.id))
    .leftJoin(toBranches, eq(schema.stockTransfers.destBranchId, toBranches.id))
    .leftJoin(shipperUsers, eq(schema.stockTransfers.shippedBy, shipperUsers.id))
    .leftJoin(receiverUsers, eq(schema.stockTransfers.receivedBy, receiverUsers.id))
    .where(and(...conditions))
    .orderBy(desc(schema.stockTransfers.shippedAt))
    .limit(limit);
}

export async function getTransferByIdFormatted(transferId: string) {
  const rows = await queryTransferHeaders([eq(schema.stockTransfers.id, transferId)], 1);
  const formatted = await formatTransferDocs(rows);
  return formatted[0] || null;
}
