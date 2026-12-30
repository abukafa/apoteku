import { db, schema } from "@apoteku/db";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { assertBranchBelongsToTenant } from "../auth/tenant-scope.js";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CreatePrescriptionItem {
  productId: string;
  productName?: string;
  qty: number;
  conversionFactor?: number;
  unit?: string;
  unitPrice: number;
  dosageNote?: string;
}

export interface CreatePrescriptionPayload {
  tenantId?: string;
  branchId?: string;
  doctorName: string;
  patientName: string;
  type: "RACIKAN" | "NON_RACIKAN";
  compoundForm?: string;
  compoundQty?: number;
  etiketType?: "PUTIH" | "BIRU";
  signa: string;
  instruction?: string;
  budDate?: string;
  tuslah?: number;
  embalase?: number;
  notes?: string;
  allergyHistory?: string;
  initialStatus?: "DRAFT" | "VERIFIED";
  verifiedByName?: string;
  prescriptionImageUrl?: string;
  items: CreatePrescriptionItem[];
}

export interface VerifyPrescriptionPayload {
  tenantId?: string;
  adminComplete?: boolean;
  doseVerified?: boolean;
  noInteraction?: boolean;
  allergyHistory?: string;
  verifiedByName?: string;
}

export interface DispensePrescriptionPayload {
  tenantId?: string;
  allergyNote?: string;
  pioPoints: string;
  pharmacistName: string;
  drugSummary?: string;
  signa?: string;
}

export interface CreateDoctorPayload {
  tenantId?: string;
  name: string;
  sip?: string;
  specialization?: string;
  hospital?: string;
  phone?: string;
}

export function formatDateTimeMinute(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value || "-");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function prescriptionSelectFields() {
  return {
    id: schema.salesTransactions.id,
    recipeNumber: schema.salesTransactions.invoiceNo,
    branchId: schema.salesTransactions.branchId,
    branchName: schema.branches.name,
    branchAddress: schema.branches.address,
    branchPhone: schema.branches.phone,
    doctorName: schema.salesTransactions.doctorName,
    patientName: schema.salesTransactions.patientName,
    date: schema.salesTransactions.createdAt,
    prescriptionImageUrl: schema.salesTransactions.prescriptionImageUrl,
    tuslah: schema.salesTransactions.tuslahAmount,
    embalase: schema.salesTransactions.embalaseAmount,
    subtotal: schema.salesTransactions.subtotal,
    grandTotal: schema.salesTransactions.grandTotal,
    paymentMethod: schema.salesTransactions.paymentMethod,
    profileType: schema.prescriptionProfiles.prescriptionType,
    compoundForm: schema.prescriptionProfiles.compoundForm,
    compoundQty: schema.prescriptionProfiles.compoundQty,
    etiketType: schema.prescriptionProfiles.etiketType,
    signa: schema.prescriptionProfiles.signa,
    instruction: schema.prescriptionProfiles.instruction,
    budDate: schema.prescriptionProfiles.budDate,
    profileNotes: schema.prescriptionProfiles.notes,
    profileStatus: schema.prescriptionProfiles.status,
    dispensedAt: schema.prescriptionProfiles.dispensedAt,
    adminComplete: schema.prescriptionProfiles.adminComplete,
    doseVerified: schema.prescriptionProfiles.doseVerified,
    noInteraction: schema.prescriptionProfiles.noInteraction,
    allergyHistory: schema.prescriptionProfiles.allergyHistory,
    verifiedByName: schema.prescriptionProfiles.verifiedByName
  };
}

export async function resolvePrescriptionBranchId(
  tenantId: string,
  branchId?: string
): Promise<string | null> {
  if (!branchId || branchId === "ALL") return null;
  if (UUID_RE.test(branchId)) {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
    return branchId;
  }
  try {
    const rows = await db
      .select({ id: schema.branches.id })
      .from(schema.branches)
      .where(
        and(
          eq(schema.branches.tenantId, tenantId),
          or(
            eq(schema.branches.code, branchId),
            eq(schema.branches.code, `HF${branchId}`),
            sql`LOWER(${schema.branches.name}) LIKE ${"%" + branchId.toLowerCase() + "%"}`
          )
        )
      )
      .limit(1);
    return rows[0]?.id || null;
  } catch (_) {
    return null;
  }
}

export async function hydratePrescriptions(trxs: any[]) {
  if (trxs.length === 0) return [];

  const trxIds = trxs.map((t) => t.id);

  const allItems = await db
    .select({
      id: schema.salesTransactionItems.id,
      transactionId: schema.salesTransactionItems.transactionId,
      productId: schema.salesTransactionItems.productId,
      productName: schema.products.name,
      qty: schema.salesTransactionItems.qty,
      unit: schema.salesTransactionItems.unitName,
      unitPrice: schema.salesTransactionItems.unitPrice,
      dosageNote: schema.salesTransactionItems.dosageRules
    })
    .from(schema.salesTransactionItems)
    .leftJoin(schema.products, eq(schema.salesTransactionItems.productId, schema.products.id))
    .where(inArray(schema.salesTransactionItems.transactionId, trxIds));

  const allCompounds = await db
    .select()
    .from(schema.salesCompounds)
    .where(inArray(schema.salesCompounds.transactionId, trxIds));

  return trxs.map((t) => {
    const items = allItems.filter((i) => i.transactionId === t.id);
    const compound = allCompounds.find((c) => c.transactionId === t.id);
    const racikanItem =
      items.find((i) => i.dosageNote?.includes("[RACIKAN:")) ||
      items.find((i) => i.unit === "Bungkus" || i.unit === "Kapsul" || i.unit === "Puyer");
    const isRacikan = t.profileType
      ? t.profileType === "RACIKAN"
      : Boolean(compound || racikanItem || Number(t.tuslah || 0) > 0);

    let racikanTitle: string | undefined;
    let racikanInstruction: string | undefined;
    let parsedDosageForm = "KAPSUL";
    if (racikanItem?.dosageNote) {
      const match = racikanItem.dosageNote.match(/\[RACIKAN:\s*([^\]]+)\]\s*(.*)/);
      if (match) {
        racikanTitle = match[1].trim();
        racikanInstruction = match[2]?.trim();
        if (racikanTitle.toLowerCase().includes("puyer") || racikanItem.unit === "Bungkus") {
          parsedDosageForm = "PUYER";
        } else if (racikanTitle.toLowerCase().includes("kapsul") || racikanItem.unit === "Kapsul") {
          parsedDosageForm = "KAPSUL";
        } else if (
          racikanTitle.toLowerCase().includes("sirup") ||
          racikanTitle.toLowerCase().includes("drop")
        ) {
          parsedDosageForm = "SIRUP";
        } else if (
          racikanTitle.toLowerCase().includes("salep") ||
          racikanTitle.toLowerCase().includes("krim")
        ) {
          parsedDosageForm = "SALEP";
        }
      }
    }

    const statusRaw = String(t.profileStatus || "DRAFT").toUpperCase();
    const status =
      statusRaw === "DISPENSED" || statusRaw === "VERIFIED" || statusRaw === "DRAFT"
        ? (statusRaw as "DRAFT" | "VERIFIED" | "DISPENSED")
        : "DRAFT";

    const defaultBud = new Date(new Date(t.date).getTime() + 30 * 86400000).toISOString().slice(0, 10);
    const itemSummary = items
      .map((i) => `${i.productName || "Obat"} (${Number(i.qty)} ${i.unit || "UNIT"})`)
      .join(", ");

    return {
      id: t.id,
      recipeNumber: t.recipeNumber,
      branchId: t.branchId,
      branchName: t.branchName || "Apotek Hafidz Farma",
      branchAddress: t.branchAddress || "",
      branchPhone: t.branchPhone || "",
      doctorName: t.doctorName || "Dokter Umum",
      patientName: t.patientName || "Pasien Resep",
      date: formatDateTimeMinute(t.date),
      type: isRacikan ? ("RACIKAN" as const) : ("NON_RACIKAN" as const),
      compoundForm:
        t.compoundForm || compound?.dosageForm || (isRacikan ? parsedDosageForm : undefined),
      compoundQty:
        t.compoundQty ??
        (compound ? Number(compound.quantity) : isRacikan ? Number(racikanItem?.qty) || 10 : undefined),
      etiketType: (t.etiketType === "BIRU" ? "BIRU" : "PUTIH") as "PUTIH" | "BIRU",
      signa:
        t.signa ||
        racikanInstruction ||
        compound?.dosageRules ||
        items[0]?.dosageNote ||
        "Sesuai aturan pakai",
      instruction: t.instruction || "Sesudah Makan",
      budDate: t.budDate || defaultBud,
      rCount: items.length || (isRacikan ? 1 : 0),
      tuslah: Number(t.tuslah || 0),
      embalase: Number(t.embalase || 0),
      drugSubtotal: Number(t.subtotal || 0),
      totalPrice: Number(t.grandTotal || 0),
      status,
      dispensedAt: t.dispensedAt ? new Date(t.dispensedAt).toISOString() : null,
      prescriptionImageUrl: t.prescriptionImageUrl || null,
      notes:
        t.profileNotes ||
        (racikanTitle
          ? `${racikanTitle} (${itemSummary})`
          : compound
            ? `${compound.compoundName} (${Number(compound.quantity)} ${compound.dosageForm})`
            : itemSummary || "Resep Non-Racikan"),
      clinicalScreening: {
        adminComplete: Boolean(t.adminComplete),
        doseVerified: Boolean(t.doseVerified),
        noInteraction: Boolean(t.noInteraction),
        allergyHistory: t.allergyHistory || "Tidak ada"
      },
      verifiedByName: t.verifiedByName || null,
      items: items.map((i) => ({
        productId: i.productId,
        productName: i.productName || "Obat Resep",
        qty: Number(i.qty),
        unit: i.unit || "TABLET",
        unitPrice: Number(i.unitPrice),
        dosageNote: i.dosageNote || ""
      }))
    };
  });
}
