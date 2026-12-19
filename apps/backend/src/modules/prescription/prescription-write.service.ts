import { db, schema } from "@apoteku/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { calculateCartTotals, generatePrescriptionNumber } from "@apoteku/core";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { requireTenantId, resolveBranchInTenant } from "../auth/tenant-scope.js";
import {
  formatDateTimeMinute,
  UUID_RE,
  type CreatePrescriptionPayload,
  type DispensePrescriptionPayload,
  type VerifyPrescriptionPayload
} from "./prescription-helpers.service.js";
import { getPrescriptionById } from "./prescription-read.service.js";

export async function createPrescription(payload: CreatePrescriptionPayload) {
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error("Resep wajib memiliki minimal 1 item obat");
  }

  const tenantId = requireTenantId(payload.tenantId, "pelayanan resep");
  const resolvedBranch = await resolveBranchInTenant(db, tenantId, payload.branchId);
  const branchId = resolvedBranch.id;

  const transactionId = crypto.randomUUID();
  const now = new Date();
  const recipeNumber = generatePrescriptionNumber(undefined, now);

  const itemsToInsert: Array<{
    id: string;
    transactionId: string;
    productId: string;
    lineNo: number;
    unitName: string;
    conversionFactor: string;
    qty: string;
    qtyBase: string;
    unitPrice: string;
    discountPercent: string;
    discountAmount: string;
    subtotal: string;
    dosageRules: string;
  }> = [];

  const calc = calculateCartTotals(
    payload.items.map((it) => ({
      qty: Number(it.qty) || 1,
      unitPrice: Number(it.unitPrice) || 0
    })),
    {
      taxRatePercent: 0,
      tuslahAmount: Number(payload.tuslah || 0),
      embalaseAmount: Number(payload.embalase || 0)
    }
  );
  const drugSubtotal = calc.subtotal;
  const tuslah = calc.tuslahAmount;
  const embalase = calc.embalaseAmount;
  const grandTotal = calc.grandTotal;

  for (let idx = 0; idx < payload.items.length; idx++) {
    const it = payload.items[idx];
    if (!UUID_RE.test(it.productId)) {
      throw new Error(`Produk tidak valid (${it.productName || it.productId})`);
    }
    const [ownedProd] = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.id, it.productId), eq(schema.products.tenantId, tenantId)))
      .limit(1);
    if (!ownedProd) {
      throw new Error(`Produk "${it.productName || it.productId}" tidak ditemukan di tenant aktif`);
    }
    const qty = Number(it.qty) || 1;
    const factor = Math.max(1, Number(it.conversionFactor || 1));
    const price = Number(it.unitPrice) || 0;
    const sub = qty * price;

    itemsToInsert.push({
      id: crypto.randomUUID(),
      transactionId,
      productId: it.productId,
      lineNo: idx + 1,
      unitName: it.unit || "TABLET",
      conversionFactor: String(factor),
      qty: String(qty),
      qtyBase: String(qty * factor),
      unitPrice: String(price),
      discountPercent: "0",
      discountAmount: "0",
      subtotal: String(sub),
      dosageRules: it.dosageNote || payload.signa
    });
  }

  const initialStatus = payload.initialStatus === "VERIFIED" ? "VERIFIED" : "DRAFT";
  const isVerified = initialStatus === "VERIFIED";
  const itemSummary = payload.items
    .map((i) => `${i.productName || "Obat"} (${i.qty} ${i.unit || "TAB"})`)
    .join(", ");
  const resolvedNotes = payload.notes?.trim() || itemSummary;

  await db.transaction(async (tx) => {
    await tx.insert(schema.salesTransactions).values({
      id: transactionId,
      tenantId,
      branchId,
      invoiceNo: recipeNumber,
      customerType: "RESEP",
      patientName: payload.patientName,
      doctorName: payload.doctorName,
      prescriptionImageUrl: payload.prescriptionImageUrl || null,
      paymentMethod: "RESEP",
      subtotal: String(drugSubtotal),
      discountPercent: "0",
      discountAmount: "0",
      taxPercent: "0",
      taxAmount: "0",
      tuslahAmount: String(tuslah),
      embalaseAmount: String(embalase),
      grandTotal: String(grandTotal),
      paidAmount: String(grandTotal),
      changeAmount: "0",
      createdAt: now
    });

    if (itemsToInsert.length > 0) {
      await tx.insert(schema.salesTransactionItems).values(itemsToInsert);
    }

    if (payload.type === "RACIKAN") {
      const compoundId = crypto.randomUUID();
      const compoundForm = payload.compoundForm || "KAPSUL";
      const compoundQty = Number(payload.compoundQty || 10);

      await tx.insert(schema.salesCompounds).values({
        id: compoundId,
        tenantId,
        transactionId,
        compoundName: resolvedNotes || `Racikan ${compoundForm} (${compoundQty} ${compoundForm})`,
        dosageForm: compoundForm,
        quantity: String(compoundQty),
        tuslahAmount: String(tuslah),
        embalaseAmount: String(embalase),
        subtotal: String(grandTotal),
        dosageRules: payload.signa
      });

      const compoundItemsToInsert = itemsToInsert.map((item, idx) => ({
        id: crypto.randomUUID(),
        compoundId,
        productId: item.productId,
        lineNo: idx + 1,
        qtyBase: item.qtyBase,
        unitPrice: item.unitPrice,
        costPrice: "0",
        subtotal: item.subtotal
      }));

      if (compoundItemsToInsert.length > 0) {
        await tx.insert(schema.salesCompoundItems).values(compoundItemsToInsert);
      }
    }

    await tx.insert(schema.prescriptionProfiles).values({
      tenantId,
      transactionId,
      prescriptionType: payload.type,
      compoundForm: payload.type === "RACIKAN" ? payload.compoundForm || "KAPSUL" : null,
      compoundQty: payload.type === "RACIKAN" ? Number(payload.compoundQty || 10) : null,
      etiketType: payload.etiketType || "PUTIH",
      signa: payload.signa,
      instruction: payload.instruction || "Sesudah Makan",
      budDate: payload.budDate || new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10),
      notes: resolvedNotes,
      status: initialStatus,
      adminComplete: isVerified,
      doseVerified: isVerified,
      noInteraction: isVerified,
      allergyHistory: payload.allergyHistory?.trim() || "Tidak ada",
      verifiedByName: isVerified ? payload.verifiedByName || null : null,
      verifiedAt: isVerified ? now : null,
      updatedAt: now
    });

    const [defaultLocation] = await tx
      .select({ id: schema.inventoryLocations.id })
      .from(schema.inventoryLocations)
      .where(
        and(
          eq(schema.inventoryLocations.branchId, branchId),
          eq(schema.inventoryLocations.isDefault, true)
        )
      )
      .limit(1);

    const anyLocation =
      defaultLocation ||
      (await tx
        .select({ id: schema.inventoryLocations.id })
        .from(schema.inventoryLocations)
        .where(eq(schema.inventoryLocations.branchId, branchId))
        .limit(1)
        .then((r) => r[0]));

    const targetLocationId = anyLocation?.id;

    if (targetLocationId) {
      for (const item of itemsToInsert) {
        const qtyToDeduct = Number(item.qtyBase) || 0;
        if (qtyToDeduct <= 0) continue;

        const batchStocks = await tx
          .select({
            id: schema.branchBatchStocks.id,
            batchId: schema.branchBatchStocks.batchId,
            qtyBase: schema.branchBatchStocks.qtyBase
          })
          .from(schema.branchBatchStocks)
          .where(
            and(
              eq(schema.branchBatchStocks.branchId, branchId),
              eq(schema.branchBatchStocks.productId, item.productId),
              sql`${schema.branchBatchStocks.qtyBase} > 0`
            )
          )
          .orderBy(desc(schema.branchBatchStocks.qtyBase))
          .limit(1);

        const activeBatch = batchStocks[0];

        await tx
          .update(schema.branchStocks)
          .set({
            totalQtyBase: sql`${schema.branchStocks.totalQtyBase} - ${qtyToDeduct}`,
            updatedAt: now
          })
          .where(
            and(
              eq(schema.branchStocks.branchId, branchId),
              eq(schema.branchStocks.productId, item.productId),
              eq(schema.branchStocks.locationId, targetLocationId)
            )
          );

        if (activeBatch) {
          await tx
            .update(schema.branchBatchStocks)
            .set({
              qtyBase: sql`GREATEST(0, ${schema.branchBatchStocks.qtyBase} - ${qtyToDeduct})`,
              updatedAt: now
            })
            .where(eq(schema.branchBatchStocks.id, activeBatch.id));
        }

        await tx.insert(schema.stockLedger).values({
          id: crypto.randomUUID(),
          tenantId,
          branchId,
          locationId: targetLocationId,
          productId: item.productId,
          batchId: activeBatch?.batchId || null,
          mutationType: "POS_SALE",
          quantityBase: String(-qtyToDeduct),
          costPerUnit: "0",
          referenceId: transactionId,
          notes: `Pelayanan resep dokter nota ${recipeNumber} (${payload.patientName || "Pasien"})`,
          createdBy: crypto.randomUUID(),
          createdAt: now
        });
      }
    }
  });

  const affectedProductIds = Array.from(
    new Set(itemsToInsert.map((i) => i.productId).filter(Boolean))
  );
  if (affectedProductIds.length > 0) {
    emitPosCatalogStockChange({
      tenantId,
      branchId,
      productIds: affectedProductIds,
      reason: "PRESCRIPTION_DISPENSE"
    });
  }

  const createdRecord = await getPrescriptionById(transactionId);
  return {
    success: true,
    message: `Resep ${recipeNumber} berhasil disimpan ke database`,
    data: createdRecord
  };
}

export async function verifyPrescription(id: string, payload: VerifyPrescriptionPayload) {
  if (!UUID_RE.test(id)) throw new Error("ID resep tidak valid");
  const tenantId = requireTenantId(payload.tenantId, "pelayanan resep");
  const [trx] = await db
    .select()
    .from(schema.salesTransactions)
    .where(and(eq(schema.salesTransactions.id, id), eq(schema.salesTransactions.tenantId, tenantId)))
    .limit(1);
  if (!trx) throw new Error("Data resep tidak ditemukan");

  const now = new Date();
  const adminComplete = payload.adminComplete ?? true;
  const doseVerified = payload.doseVerified ?? true;
  const noInteraction = payload.noInteraction ?? true;
  const allergyHistory = payload.allergyHistory || "Tidak ada";

  await db
    .insert(schema.prescriptionProfiles)
    .values({
      tenantId: trx.tenantId,
      transactionId: trx.id,
      prescriptionType: "NON_RACIKAN",
      etiketType: "PUTIH",
      status: "VERIFIED",
      adminComplete,
      doseVerified,
      noInteraction,
      allergyHistory,
      verifiedByName: payload.verifiedByName || null,
      verifiedAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: schema.prescriptionProfiles.transactionId,
      set: {
        status: "VERIFIED",
        adminComplete,
        doseVerified,
        noInteraction,
        allergyHistory,
        verifiedByName: payload.verifiedByName || null,
        verifiedAt: now,
        updatedAt: now
      }
    });

  const updated = await getPrescriptionById(id, tenantId);
  return {
    success: true,
    message: `Skrining klinis resep ${trx.invoiceNo} diverifikasi`,
    data: updated
  };
}

export async function dispensePrescription(id: string, payload: DispensePrescriptionPayload) {
  if (!UUID_RE.test(id)) throw new Error("ID resep tidak valid");
  const tenantId = requireTenantId(payload.tenantId, "pelayanan resep");
  const existing = await getPrescriptionById(id, tenantId);
  if (!existing) throw new Error("Data resep tidak ditemukan");

  const [trx] = await db
    .select()
    .from(schema.salesTransactions)
    .where(and(eq(schema.salesTransactions.id, id), eq(schema.salesTransactions.tenantId, tenantId)))
    .limit(1);
  if (!trx) throw new Error("Transaksi resep tidak ditemukan");

  const now = new Date();
  const allergyNote =
    payload.allergyNote?.trim() || existing.clinicalScreening.allergyHistory || "Tidak ada alergi obat";
  const drugSummary = payload.drugSummary?.trim() || existing.notes || "Obat Resep";
  const signa = payload.signa?.trim() || `${existing.signa} (${existing.instruction})`;

  let createdCounseling: any = null;

  await db.transaction(async (tx) => {
    await tx
      .insert(schema.prescriptionProfiles)
      .values({
        tenantId: trx.tenantId,
        transactionId: trx.id,
        prescriptionType: existing.type,
        etiketType: existing.etiketType,
        status: "DISPENSED",
        adminComplete: true,
        doseVerified: true,
        noInteraction: true,
        allergyHistory: allergyNote,
        dispensedAt: now,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: schema.prescriptionProfiles.transactionId,
        set: {
          status: "DISPENSED",
          adminComplete: true,
          doseVerified: true,
          noInteraction: true,
          allergyHistory: allergyNote,
          dispensedAt: now,
          updatedAt: now
        }
      });

    const [cRow] = await tx
      .insert(schema.prescriptionCounselings)
      .values({
        tenantId: trx.tenantId,
        branchId: trx.branchId,
        transactionId: trx.id,
        recipeNumber: existing.recipeNumber,
        patientName: existing.patientName,
        doctorName: existing.doctorName,
        drugSummary,
        signa,
        allergyNote,
        pioPoints: payload.pioPoints,
        pharmacistName: payload.pharmacistName,
        counseledAt: now
      })
      .returning();

    createdCounseling = {
      id: cRow.id,
      recipeNumber: cRow.recipeNumber,
      branchId: cRow.branchId,
      date: formatDateTimeMinute(cRow.counseledAt),
      patientName: cRow.patientName,
      doctorName: cRow.doctorName || "Dokter Umum",
      drugSummary: cRow.drugSummary,
      signa: cRow.signa || "",
      allergyNote: cRow.allergyNote || "Tidak ada",
      pioPoints: cRow.pioPoints,
      pharmacistName: cRow.pharmacistName
    };
  });

  const updatedPrescription = await getPrescriptionById(id);
  return {
    success: true,
    message: `Obat diserahkan & dokumentasi PIO untuk ${existing.recipeNumber} tersimpan`,
    data: {
      prescription: updatedPrescription,
      counseling: createdCounseling
    }
  };
}
