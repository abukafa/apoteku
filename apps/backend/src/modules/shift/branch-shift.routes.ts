import { Elysia, t } from "elysia";
import { branchShiftService } from "./branch-shift.service.js";

export const branchShiftRoutes = new Elysia({ prefix: "/api/branch-shifts" })
  .derive((ctx: any) => {
    const tenantId = ctx.tenant?.tenantId || (ctx.headers?.["x-tenant-id"] as string) || undefined;
    const assignedBranchId = ctx.tenant?.assignedBranchId || null;
    const branchId = assignedBranchId || (ctx.headers?.["x-branch-id"] as string) || undefined;
    return { tenantId, branchId };
  })
  // 1. LIST JADWAL SHIFT PER CABANG
  .get(
    "",
    async ({ query, tenantId, branchId, set }) => {
      try {
        const targetBranch = (query.branch_id || query.branchId || branchId || "").trim();
        if (!targetBranch || targetBranch === "ALL") {
          set.status = 400;
          return { success: false, error: "Parameter branch_id wajib diisi.", data: [] };
        }
        const activeOnly = query.active_only === "true" || query.active_only === "1";
        const data = await branchShiftService.listByBranch(targetBranch, activeOnly, tenantId);
        return { success: true, data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err?.message || "Gagal memuat jadwal shift cabang.", data: [] };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        branchId: t.Optional(t.String()),
        active_only: t.Optional(t.String())
      }),
      detail: {
        tags: ["Shift"],
        summary: "Daftar Master Jadwal Shift per Cabang"
      }
    }
  )

  // 2. TAMBAH JADWAL SHIFT CABANG
  .post(
    "",
    async ({ body, tenantId, set }) => {
      try {
        const created = await branchShiftService.createShift({
          tenantId,
          branchId: body.branchId,
          name: body.name,
          startTime: body.startTime,
          endTime: body.endTime,
          sortOrder: body.sortOrder,
          isActive: body.isActive
        });
        return {
          success: true,
          message: `Jadwal shift "${created.name}" berhasil ditambahkan.`,
          data: created
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err?.message || "Gagal menambahkan jadwal shift." };
      }
    },
    {
      body: t.Object({
        branchId: t.String({ minLength: 1 }),
        name: t.String({ minLength: 1 }),
        startTime: t.String({ minLength: 4 }),
        endTime: t.String({ minLength: 4 }),
        sortOrder: t.Optional(t.Number({ minimum: 1 })),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Shift"],
        summary: "Tambah Jadwal Shift Baru pada Cabang"
      }
    }
  )

  // 3. IMPORT JADWAL SHIFT DARI CABANG LAIN (GABUNG / SKIP DUPLIKAT)
  .post(
    "/import",
    async ({ body, tenantId, set }) => {
      try {
        const result = await branchShiftService.importFromBranch(
          body.sourceBranchId,
          body.targetBranchId,
          tenantId
        );
        const msg =
          result.importedCount > 0
            ? `${result.importedCount} shift berhasil di-import dari ${result.sourceBranchName}${result.skippedCount > 0 ? ` (${result.skippedCount} duplikat dilewati)` : ""}.`
            : `Semua shift dari ${result.sourceBranchName} sudah ada di cabang ini (${result.skippedCount} dilewati).`;
        return {
          success: true,
          message: msg,
          data: result
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err?.message || "Gagal meng-import jadwal shift dari cabang lain." };
      }
    },
    {
      body: t.Object({
        sourceBranchId: t.String({ minLength: 1 }),
        targetBranchId: t.String({ minLength: 1 })
      }),
      detail: {
        tags: ["Shift"],
        summary: "Import Jadwal Shift dari Cabang Lain (Skip Duplikat)"
      }
    }
  )

  // 4. EDIT JADWAL SHIFT CABANG
  .put(
    "/:id",
    async ({ params, body, tenantId, set }) => {
      try {
        const updated = await branchShiftService.updateShift(params.id, {
          name: body.name,
          startTime: body.startTime,
          endTime: body.endTime,
          sortOrder: body.sortOrder,
          isActive: body.isActive
        }, tenantId);
        return {
          success: true,
          message: `Jadwal shift "${updated.name}" berhasil diperbarui.`,
          data: updated
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err?.message || "Gagal memperbarui jadwal shift." };
      }
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        startTime: t.Optional(t.String()),
        endTime: t.Optional(t.String()),
        sortOrder: t.Optional(t.Number({ minimum: 1 })),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Shift"],
        summary: "Perbarui Jadwal Shift Cabang"
      }
    }
  )

  // 5. HAPUS JADWAL SHIFT CABANG
  .delete(
    "/:id",
    async ({ params, tenantId, set }) => {
      try {
        const deleted = await branchShiftService.deleteShift(params.id, tenantId);
        return {
          success: true,
          message: `Jadwal shift "${deleted.name}" berhasil dihapus.`,
          data: deleted
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err?.message || "Gagal menghapus jadwal shift." };
      }
    },
    {
      detail: {
        tags: ["Shift"],
        summary: "Hapus Jadwal Shift Cabang (Riwayat Shift Lama Tetap Aman)"
      }
    }
  );
