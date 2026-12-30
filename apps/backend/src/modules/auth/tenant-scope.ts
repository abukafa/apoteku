import { db, schema } from "@apoteku/db";
import { and, eq } from "drizzle-orm";
import { isUuidString } from "@apoteku/core";

export class TenantScopeError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 403, code = "TENANT_SCOPE_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requireTenantId(candidate?: string | null, contextLabel = "operasi ini"): string {
  const clean = typeof candidate === "string" ? candidate.trim() : "";
  if (!isUuidString(clean)) {
    throw new TenantScopeError(
      `Identitas tenant aktif tidak valid untuk ${contextLabel}.`,
      400,
      "MISSING_TENANT_CONTEXT"
    );
  }
  return clean;
}

/**
 * Memastikan branchId valid milik tenantId tertentu dan menghormati pembatasan cabang penugasan staf.
 */
export async function assertBranchBelongsToTenant(
  txOrDb: any,
  branchId: string,
  tenantId: string,
  assignedBranchId?: string | null
): Promise<{ id: string; code: string; name: string; tenantId: string }> {
  const cleanBranchId = (branchId || "").trim();
  if (!isUuidString(cleanBranchId)) {
    throw new TenantScopeError("ID cabang tidak valid.", 400, "INVALID_BRANCH_ID");
  }

  const cleanAssigned = (assignedBranchId || "").trim();
  if (cleanAssigned && cleanAssigned.toUpperCase() !== "ALL" && isUuidString(cleanAssigned)) {
    if (cleanAssigned !== cleanBranchId) {
      throw new TenantScopeError(
        "Akses ditolak: Anda hanya berwenang mengakses cabang penugasan Anda.",
        403,
        "FORBIDDEN_BRANCH_SCOPE"
      );
    }
  }

  const [branch] = await txOrDb
    .select({
      id: schema.branches.id,
      code: schema.branches.code,
      name: schema.branches.name,
      tenantId: schema.branches.tenantId
    })
    .from(schema.branches)
    .where(and(eq(schema.branches.id, cleanBranchId), eq(schema.branches.tenantId, tenantId)))
    .limit(1);

  if (!branch) {
    throw new TenantScopeError(
      "Cabang tidak ditemukan atau bukan milik tenant apotek aktif.",
      403,
      "FORBIDDEN_BRANCH_TENANT"
    );
  }

  return branch;
}

/**
 * Mengambil default cabang milik tenant bila caller tidak menentukan cabang spesifik (tidak pernah lintas tenant).
 */
export async function resolveBranchInTenant(
  txOrDb: any,
  tenantId: string,
  requestedBranchId?: string | null,
  assignedBranchId?: string | null
): Promise<{ id: string; code: string; name: string; tenantId: string }> {
  const cleanReq = (requestedBranchId || "").trim();
  if (cleanReq && cleanReq !== "ALL" && cleanReq !== "1") {
    return await assertBranchBelongsToTenant(txOrDb, cleanReq, tenantId, assignedBranchId);
  }

  const cleanAssigned = (assignedBranchId || "").trim();
  if (cleanAssigned && cleanAssigned.toUpperCase() !== "ALL" && isUuidString(cleanAssigned)) {
    return await assertBranchBelongsToTenant(txOrDb, cleanAssigned, tenantId, assignedBranchId);
  }

  const [firstBranch] = await txOrDb
    .select({
      id: schema.branches.id,
      code: schema.branches.code,
      name: schema.branches.name,
      tenantId: schema.branches.tenantId
    })
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenantId))
    .orderBy(schema.branches.code)
    .limit(1);

  if (!firstBranch) {
    throw new TenantScopeError("Cabang belum tersedia pada tenant apotek ini.", 404, "BRANCH_NOT_FOUND");
  }

  return firstBranch;
}

/**
 * Memastikan entity dengan UUID tertentu benar-benar milik tenant aktif.
 */
export async function assertEntityBelongsToTenant(
  txOrDb: any,
  table: { id: any; tenantId: any },
  entityId: string,
  tenantId: string,
  entityLabel = "Data"
): Promise<string> {
  const cleanId = (entityId || "").trim();
  if (!isUuidString(cleanId)) {
    throw new TenantScopeError(`${entityLabel} tidak valid.`, 400, "INVALID_ENTITY_ID");
  }
  const [row] = await txOrDb
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, cleanId), eq(table.tenantId, tenantId)))
    .limit(1);

  if (!row) {
    throw new TenantScopeError(
      `${entityLabel} tidak ditemukan atau bukan milik tenant apotek aktif.`,
      403,
      "FORBIDDEN_TENANT_ENTITY"
    );
  }
  return cleanId;
}

/**
 * Mengambil userId aktif milik tenant tertentu bila caller tidak mengirim UUID user valid (pengganti UUID dummy).
 */
export async function resolveActorUserIdForTenant(
  txOrDb: any,
  candidateUserId: string | null | undefined,
  tenantId: string
): Promise<string | null> {
  const cleanCandidate = (candidateUserId || "").trim();
  if (isUuidString(cleanCandidate)) {
    const [matched] = await txOrDb
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.id, cleanCandidate))
      .limit(1);
    if (matched) return matched.id;
  }

  const [tenantUser] = await txOrDb
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.isActive, true)))
    .limit(1);

  return tenantUser?.id ?? null;
}

export async function getDefaultPharmacistForTenant(
  txOrDb: any,
  tenantId: string,
  branchId?: string | null
): Promise<string> {
  if (isUuidString(branchId)) {
    const [br] = await txOrDb
      .select({ pharmacistName: schema.branches.pharmacistName })
      .from(schema.branches)
      .where(and(eq(schema.branches.id, branchId), eq(schema.branches.tenantId, tenantId)))
      .limit(1);
    const list = Array.isArray(br?.pharmacistName) ? br.pharmacistName.filter(Boolean) : [];
    if (list.length > 0) return String(list[0]);
  }
  const [firstBr] = await txOrDb
    .select({ pharmacistName: schema.branches.pharmacistName })
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenantId))
    .orderBy(schema.branches.code)
    .limit(1);
  const list = Array.isArray(firstBr?.pharmacistName) ? firstBr.pharmacistName.filter(Boolean) : [];
  return list[0] ? String(list[0]) : "Apoteker Penanggung Jawab";
}
