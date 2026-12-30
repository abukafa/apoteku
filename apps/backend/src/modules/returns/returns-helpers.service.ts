import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";

export interface ReplacementItem {
  productId: string;
  productName: string;
  batchNo?: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

export interface CustomerReturnPayload {
  tenantId?: string;
  branchId: string;
  customerName: string;
  originalTrx?: string;
  productId?: string;
  productName: string;
  batchNo?: string;
  qty: number;
  unit?: string;
  refundAmount: number;
  stockDisposition: "LAYAK_JUAL" | "KARANTINA";
  compensationType: "REFUND_TUNAI" | "TUKAR_BARANG";
  reason?: string;
  cashier?: string;
  replacementItems?: ReplacementItem[];
  additionalPaid?: number;
  paymentMethod?: string;
}

export interface SupplierReturnPayload {
  tenantId?: string;
  branchId: string;
  supplierName: string;
  invoiceRef?: string;
  productId?: string;
  productName: string;
  batchNo?: string;
  qty: number;
  unit?: string;
  totalValue: number;
  settlementType: "NOTA_KREDIT" | "TUKAR_BATCH";
  reason?: string;
  pic?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isReturnUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

export async function getDefaultReturnLocation(branchId: string): Promise<string | null> {
  const [loc] = await db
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

  const [anyLoc] = await db
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(eq(schema.inventoryLocations.branchId, branchId))
    .limit(1);
  return anyLoc ? anyLoc.id : null;
}

/**
 * Mencocokkan productId dan batchId milik tenant aktif berdasarkan ID, nama produk, dan nomor batch.
 */
export async function resolveReturnProductAndBatch(
  tenantId: string,
  productId?: string,
  productName?: string,
  batchNo?: string
): Promise<{ validProductId: string | null; validBatchId: string | null }> {
  let validProductId: string | null = null;
  if (isReturnUuid(productId)) {
    const [p] = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenantId)))
      .limit(1);
    if (p) validProductId = p.id;
  }
  if (!validProductId && productName) {
    const [p] = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.tenantId, tenantId), sql`${schema.products.name} ILIKE ${productName}`))
      .limit(1);
    if (p) validProductId = p.id;
  }

  let validBatchId: string | null = null;
  if (validProductId && batchNo) {
    const [b] = await db
      .select({ id: schema.productBatches.id })
      .from(schema.productBatches)
      .where(
        and(
          eq(schema.productBatches.tenantId, tenantId),
          eq(schema.productBatches.productId, validProductId),
          eq(schema.productBatches.batchNo, batchNo)
        )
      )
      .limit(1);
    if (b) validBatchId = b.id;
  }

  return { validProductId, validBatchId };
}

/**
 * Menghitung faktor konversi dan jumlah dasar (qtyBase) dari satuan produk retur/pengganti.
 */
export async function resolveReturnQtyBase(
  productId: string | null | undefined,
  unitName: string | undefined,
  qty: number
): Promise<{ conversionFactor: number; qtyBase: number }> {
  let conversionFactor = 1;
  if (productId && unitName) {
    const [unitRow] = await db
      .select({ conversionFactor: schema.productUnits.conversionFactor })
      .from(schema.productUnits)
      .where(
        and(
          eq(schema.productUnits.productId, productId),
          sql`LOWER(${schema.productUnits.unitName}) = LOWER(${unitName})`
        )
      )
      .limit(1);

    if (unitRow && unitRow.conversionFactor) {
      conversionFactor = Math.max(1, Number(unitRow.conversionFactor));
    }
  }
  const qtyBase = Math.round(Number(qty) * conversionFactor * 1000000) / 1000000;
  return { conversionFactor, qtyBase };
}
