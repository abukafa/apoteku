import { db, schema } from "@apoteku/db";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { requireTenantId } from "../auth/tenant-scope.js";
import {
  formatDateTimeMinute,
  hydratePrescriptions,
  prescriptionSelectFields,
  resolvePrescriptionBranchId,
  UUID_RE,
  type CreateDoctorPayload
} from "./prescription-helpers.service.js";

export async function getPrescriptionById(id: string, tenantIdCandidate?: string) {
  if (!UUID_RE.test(id)) return null;
  const whereExpr =
    tenantIdCandidate && UUID_RE.test(tenantIdCandidate)
      ? and(eq(schema.salesTransactions.id, id), eq(schema.salesTransactions.tenantId, tenantIdCandidate))
      : eq(schema.salesTransactions.id, id);
  const rows = await db
    .select(prescriptionSelectFields())
    .from(schema.salesTransactions)
    .leftJoin(schema.branches, eq(schema.salesTransactions.branchId, schema.branches.id))
    .leftJoin(
      schema.prescriptionProfiles,
      eq(schema.salesTransactions.id, schema.prescriptionProfiles.transactionId)
    )
    .where(whereExpr)
    .limit(1);

  const hydrated = await hydratePrescriptions(rows);
  return hydrated[0] || null;
}

export async function getPrescriptions(tenantId?: string, branchId?: string, limit = 100) {
  const resolvedTenantId = requireTenantId(tenantId, "pelayanan resep");
  const conditions: any[] = [
    eq(schema.salesTransactions.tenantId, resolvedTenantId),
    sql`(${schema.salesTransactions.customerType} = 'RESEP' OR ${schema.salesTransactions.doctorName} IS NOT NULL OR ${schema.salesTransactions.prescriptionImageUrl} IS NOT NULL OR ${schema.salesTransactions.tuslahAmount} > 0)`
  ];

  if (branchId && branchId !== "ALL") {
    const resolvedBranch = await resolvePrescriptionBranchId(resolvedTenantId, branchId);
    if (resolvedBranch) {
      conditions.push(eq(schema.salesTransactions.branchId, resolvedBranch));
    }
  }

  const trxs = await db
    .select(prescriptionSelectFields())
    .from(schema.salesTransactions)
    .leftJoin(schema.branches, eq(schema.salesTransactions.branchId, schema.branches.id))
    .leftJoin(
      schema.prescriptionProfiles,
      eq(schema.salesTransactions.id, schema.prescriptionProfiles.transactionId)
    )
    .where(and(...conditions))
    .orderBy(desc(schema.salesTransactions.createdAt))
    .limit(limit);

  return hydratePrescriptions(trxs);
}

export async function getCounselings(tenantId?: string, branchId?: string, limit = 100) {
  const resolvedTenantId = requireTenantId(tenantId, "pelayanan resep");
  const conditions: any[] = [eq(schema.prescriptionCounselings.tenantId, resolvedTenantId)];

  if (branchId && branchId !== "ALL") {
    const resolvedBranch = await resolvePrescriptionBranchId(resolvedTenantId, branchId);
    if (resolvedBranch) {
      conditions.push(eq(schema.prescriptionCounselings.branchId, resolvedBranch));
    }
  }

  const rows = await db
    .select()
    .from(schema.prescriptionCounselings)
    .where(and(...conditions))
    .orderBy(desc(schema.prescriptionCounselings.counseledAt))
    .limit(limit);

  return rows.map((c) => ({
    id: c.id,
    recipeNumber: c.recipeNumber,
    branchId: c.branchId,
    date: formatDateTimeMinute(c.counseledAt),
    patientName: c.patientName,
    doctorName: c.doctorName || "Dokter Umum",
    drugSummary: c.drugSummary,
    signa: c.signa || "",
    allergyNote: c.allergyNote || "Tidak ada",
    pioPoints: c.pioPoints,
    pharmacistName: c.pharmacistName
  }));
}

export async function getDoctors(tenantId?: string) {
  const resolvedTenantId = requireTenantId(tenantId, "pelayanan resep");
  const rows = await db
    .select()
    .from(schema.doctors)
    .where(and(eq(schema.doctors.tenantId, resolvedTenantId), eq(schema.doctors.isActive, true)))
    .orderBy(asc(schema.doctors.name));

  return rows.map((d) => ({
    id: d.id,
    name: d.name,
    sip: d.sip || "-",
    specialization: d.specialization || "Dokter Umum",
    hospital: d.hospital || "Praktek Mandiri",
    phone: d.phone || ""
  }));
}

export async function createDoctor(payload: CreateDoctorPayload) {
  if (!payload.name?.trim()) {
    throw new Error("Nama dokter wajib diisi");
  }
  const tenantId = requireTenantId(payload.tenantId, "pelayanan resep");

  const [created] = await db
    .insert(schema.doctors)
    .values({
      tenantId,
      name: payload.name.trim(),
      sip: payload.sip?.trim() || null,
      specialization: payload.specialization?.trim() || "Dokter Umum",
      hospital: payload.hospital?.trim() || "Praktek Mandiri",
      phone: payload.phone?.trim() || null,
      isActive: true
    })
    .returning();

  return {
    success: true,
    message: `Dokter "${created.name}" berhasil ditambahkan`,
    data: {
      id: created.id,
      name: created.name,
      sip: created.sip || "-",
      specialization: created.specialization || "Dokter Umum",
      hospital: created.hospital || "Praktek Mandiri",
      phone: created.phone || ""
    }
  };
}
