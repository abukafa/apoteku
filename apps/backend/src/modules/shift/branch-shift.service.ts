import { db, schema } from "@apoteku/db";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import {
  normalizeBranchShiftName,
  validateShiftTimeFormat,
  formatBranchShiftLabel
} from "@apoteku/core";
import { requireTenantId, assertBranchBelongsToTenant } from "../auth/tenant-scope.js";

export interface BranchShiftRecord {
  id: string;
  tenantId: string;
  branchId: string;
  name: string;
  startTime: string;
  endTime: string;
  sortOrder: number;
  isActive: boolean;
  label: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateBranchShiftInput {
  tenantId?: string;
  branchId: string;
  name: string;
  startTime: string;
  endTime: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface UpdateBranchShiftInput {
  name?: string;
  startTime?: string;
  endTime?: string;
  sortOrder?: number;
  isActive?: boolean;
}

function mapShiftRow(row: typeof schema.branchShifts.$inferSelect): BranchShiftRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    name: row.name,
    startTime: row.startTime,
    endTime: row.endTime,
    sortOrder: Number(row.sortOrder || 1),
    isActive: Boolean(row.isActive),
    label: formatBranchShiftLabel({
      name: row.name,
      startTime: row.startTime,
      endTime: row.endTime
    }),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

class BranchShiftService {
  private async resolveBranchAndTenant(branchId: string, tenantIdCandidate?: string) {
    const requiredTenantId = requireTenantId(tenantIdCandidate, "jadwal shift cabang");
    const branch = await assertBranchBelongsToTenant(db, branchId, requiredTenantId);

    return {
      branchId: branch.id,
      branchName: branch.name,
      tenantId: branch.tenantId
    };
  }

  async listByBranch(branchId: string, activeOnly = false, tenantIdCandidate?: string): Promise<BranchShiftRecord[]> {
    const tenantId = requireTenantId(tenantIdCandidate, "daftar jadwal shift cabang");
    await assertBranchBelongsToTenant(db, branchId, tenantId);

    const conditions = [
      eq(schema.branchShifts.tenantId, tenantId),
      eq(schema.branchShifts.branchId, branchId)
    ];
    if (activeOnly) {
      conditions.push(eq(schema.branchShifts.isActive, true));
    }

    const rows = await db
      .select()
      .from(schema.branchShifts)
      .where(and(...conditions))
      .orderBy(
        asc(schema.branchShifts.sortOrder),
        asc(schema.branchShifts.startTime),
        asc(schema.branchShifts.name)
      );

    return rows.map(mapShiftRow);
  }

  async getById(id: string): Promise<BranchShiftRecord | null> {
    const [row] = await db
      .select()
      .from(schema.branchShifts)
      .where(eq(schema.branchShifts.id, id))
      .limit(1);
    return row ? mapShiftRow(row) : null;
  }

  async createShift(input: CreateBranchShiftInput): Promise<BranchShiftRecord> {
    const cleanName = normalizeBranchShiftName(input.name);
    if (!cleanName) {
      throw new Error("Nama shift wajib diisi.");
    }
    const startTime = String(input.startTime || "").trim();
    const endTime = String(input.endTime || "").trim();
    if (!validateShiftTimeFormat(startTime) || !validateShiftTimeFormat(endTime)) {
      throw new Error("Format jam mulai dan jam selesai harus HH:mm (contoh: 07:00 - 15:00).");
    }

    const { branchId, tenantId } = await this.resolveBranchAndTenant(input.branchId, input.tenantId);

    // Cek duplikat nama (case-insensitive) pada cabang yang sama
    const [dup] = await db
      .select({ id: schema.branchShifts.id })
      .from(schema.branchShifts)
      .where(
        and(
          eq(schema.branchShifts.branchId, branchId),
          sql`LOWER(BTRIM(${schema.branchShifts.name})) = LOWER(${cleanName})`
        )
      )
      .limit(1);

    if (dup) {
      throw new Error(`Jadwal shift "${cleanName}" sudah ada pada cabang ini.`);
    }

    let sortOrder = Number(input.sortOrder || 0);
    if (!Number.isFinite(sortOrder) || sortOrder <= 0) {
      const [maxRow] = await db
        .select({ maxSort: sql<number>`COALESCE(MAX(${schema.branchShifts.sortOrder}), 0)::int` })
        .from(schema.branchShifts)
        .where(eq(schema.branchShifts.branchId, branchId));
      sortOrder = Number(maxRow?.maxSort || 0) + 1;
    }

    const [created] = await db
      .insert(schema.branchShifts)
      .values({
        tenantId,
        branchId,
        name: cleanName,
        startTime,
        endTime,
        sortOrder: Math.round(sortOrder),
        isActive: input.isActive !== false
      })
      .returning();

    return mapShiftRow(created);
  }

  async updateShift(id: string, input: UpdateBranchShiftInput, tenantIdCandidate?: string): Promise<BranchShiftRecord> {
    const tenantId = requireTenantId(tenantIdCandidate, "ubah jadwal shift");
    const [existing] = await db
      .select()
      .from(schema.branchShifts)
      .where(and(eq(schema.branchShifts.id, id), eq(schema.branchShifts.tenantId, tenantId)))
      .limit(1);

    if (!existing) {
      throw new Error("Jadwal shift tidak ditemukan.");
    }

    const nextName =
      input.name !== undefined ? normalizeBranchShiftName(input.name) : existing.name;
    if (!nextName) {
      throw new Error("Nama shift tidak boleh kosong.");
    }

    const nextStart =
      input.startTime !== undefined ? String(input.startTime).trim() : existing.startTime;
    const nextEnd =
      input.endTime !== undefined ? String(input.endTime).trim() : existing.endTime;

    if (!validateShiftTimeFormat(nextStart) || !validateShiftTimeFormat(nextEnd)) {
      throw new Error("Format jam mulai dan jam selesai harus HH:mm (contoh: 07:00 - 15:00).");
    }

    // Cek duplikat nama pada cabang yang sama selain baris ini
    const [dup] = await db
      .select({ id: schema.branchShifts.id })
      .from(schema.branchShifts)
      .where(
        and(
          eq(schema.branchShifts.branchId, existing.branchId),
          ne(schema.branchShifts.id, id),
          sql`LOWER(BTRIM(${schema.branchShifts.name})) = LOWER(${nextName})`
        )
      )
      .limit(1);

    if (dup) {
      throw new Error(`Jadwal shift "${nextName}" sudah digunakan pada cabang ini.`);
    }

    const nextSort =
      input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder)) && Number(input.sortOrder) > 0
        ? Math.round(Number(input.sortOrder))
        : existing.sortOrder;

    const [updated] = await db
      .update(schema.branchShifts)
      .set({
        name: nextName,
        startTime: nextStart,
        endTime: nextEnd,
        sortOrder: nextSort,
        isActive: input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
        updatedAt: new Date()
      })
      .where(eq(schema.branchShifts.id, id))
      .returning();

    return mapShiftRow(updated);
  }

  async deleteShift(id: string, tenantIdCandidate?: string): Promise<{ id: string; name: string; branchId: string }> {
    const tenantId = requireTenantId(tenantIdCandidate, "hapus jadwal shift");
    const [deleted] = await db
      .delete(schema.branchShifts)
      .where(and(eq(schema.branchShifts.id, id), eq(schema.branchShifts.tenantId, tenantId)))
      .returning({
        id: schema.branchShifts.id,
        name: schema.branchShifts.name,
        branchId: schema.branchShifts.branchId
      });

    if (!deleted) {
      throw new Error("Jadwal shift tidak ditemukan atau sudah dihapus.");
    }

    return deleted;
  }

  async importFromBranch(sourceBranchId: string, targetBranchId: string, tenantIdCandidate?: string) {
    if (!sourceBranchId || !targetBranchId) {
      throw new Error("Cabang sumber dan cabang tujuan wajib dipilih.");
    }
    if (sourceBranchId === targetBranchId) {
      throw new Error("Cabang sumber dan cabang tujuan tidak boleh sama.");
    }

    const tenantId = requireTenantId(tenantIdCandidate, "import jadwal shift");
    const sourceInfo = await this.resolveBranchAndTenant(sourceBranchId, tenantId);
    const targetInfo = await this.resolveBranchAndTenant(targetBranchId, tenantId);

    const sourceShifts = await this.listByBranch(sourceInfo.branchId, false, tenantId);
    if (sourceShifts.length === 0) {
      throw new Error(`Cabang "${sourceInfo.branchName}" belum memiliki data shift untuk di-import.`);
    }

    return await db.transaction(async (tx) => {
      const existingTargetRows = await tx
        .select()
        .from(schema.branchShifts)
        .where(eq(schema.branchShifts.branchId, targetInfo.branchId))
        .orderBy(asc(schema.branchShifts.sortOrder));

      const existingNames = new Set(
        existingTargetRows.map((r) => normalizeBranchShiftName(r.name).toLowerCase())
      );

      let nextSort = existingTargetRows.reduce(
        (max, r) => Math.max(max, Number(r.sortOrder || 0)),
        0
      );

      const toInsert: Array<typeof schema.branchShifts.$inferInsert> = [];
      let skippedCount = 0;

      for (const s of sourceShifts) {
        const key = normalizeBranchShiftName(s.name).toLowerCase();
        if (existingNames.has(key)) {
          skippedCount++;
          continue;
        }
        existingNames.add(key);
        nextSort += 1;
        toInsert.push({
          tenantId: targetInfo.tenantId,
          branchId: targetInfo.branchId,
          name: normalizeBranchShiftName(s.name),
          startTime: s.startTime,
          endTime: s.endTime,
          sortOrder: nextSort,
          isActive: s.isActive
        });
      }

      if (toInsert.length > 0) {
        await tx.insert(schema.branchShifts).values(toInsert);
      }

      const finalRows = await tx
        .select()
        .from(schema.branchShifts)
        .where(eq(schema.branchShifts.branchId, targetInfo.branchId))
        .orderBy(
          asc(schema.branchShifts.sortOrder),
          asc(schema.branchShifts.startTime),
          asc(schema.branchShifts.name)
        );

      return {
        sourceBranchName: sourceInfo.branchName,
        targetBranchName: targetInfo.branchName,
        importedCount: toInsert.length,
        skippedCount,
        shifts: finalRows.map(mapShiftRow)
      };
    });
  }
}

export const branchShiftService = new BranchShiftService();
