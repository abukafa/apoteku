import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { and, eq } from "drizzle-orm";
import {
  resolveActiveManagementTenant,
  verifyBranchScopeAccess
} from "./auth-scope.helpers.js";

export const inventoryLocationsRoutes = new Elysia({ name: "inventory-locations-routes" })
  // 6. INVENTORY LOCATIONS (LOKASI SIMPAN STOK PER CABANG)
  .get(
    "/inventory-locations",
    async ({ query, headers, tenant, set }: any) => {
      try {
        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>
        );
        if (resolved.blocked) {
          set.status = 403;
          return { success: false, error: "Subdomain tidak terdaftar", data: [] };
        }
        const activeTenantId = tenant?.tenantId || resolved.tenant?.id;
        if (!activeTenantId) {
          set.status = 400;
          return { success: false, error: "Tenant tidak ditemukan", data: [] };
        }

        const branchId = query.branch_id;
        const conditions = [eq(schema.inventoryLocations.tenantId, activeTenantId)];
        if (branchId && branchId !== "ALL") {
          conditions.push(eq(schema.inventoryLocations.branchId, branchId));
        }

        const rows = await db
          .select({
            id: schema.inventoryLocations.id,
            tenantId: schema.inventoryLocations.tenantId,
            branchId: schema.inventoryLocations.branchId,
            code: schema.inventoryLocations.code,
            name: schema.inventoryLocations.name,
            isDefault: schema.inventoryLocations.isDefault,
            isActive: schema.inventoryLocations.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.inventoryLocations)
          .leftJoin(schema.branches, eq(schema.inventoryLocations.branchId, schema.branches.id))
          .where(and(...conditions))
          .orderBy(schema.inventoryLocations.code);

        return {
          success: true,
          data: rows
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Daftar Lokasi Penyimpanan Inventori (Etalase / Gudang)"
      }
    }
  )

  .post(
    "/inventory-locations",
    async ({ body, headers, set }) => {
      try {
        const scope = await verifyBranchScopeAccess(headers, body.branchId, false);
        if (!scope.allowed) {
          set.status = scope.status || 403;
          return { success: false, error: scope.error };
        }

        const code = body.code.trim().toUpperCase();
        const name = body.name.trim();
        if (!body.branchId || !code || !name) {
          set.status = 400;
          return { success: false, error: "Cabang, kode lokasi, dan nama lokasi wajib diisi" };
        }

        // Resolusi tenantId terverifikasi dari tenant aktif + verifikasi cabang milik tenant tersebut
        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>
        );
        if (resolved.blocked || !resolved.tenant?.id) {
          set.status = 403;
          return { success: false, error: "Tenant aktif tidak valid" };
        }
        const tenantId = resolved.tenant.id;

        const [branchRow] = await db
          .select({ id: schema.branches.id })
          .from(schema.branches)
          .where(and(eq(schema.branches.id, body.branchId), eq(schema.branches.tenantId, tenantId)))
          .limit(1);

        if (!branchRow) {
          set.status = 403;
          return { success: false, error: "Cabang tujuan tidak ditemukan atau bukan milik tenant ini" };
        }

        if (body.isDefault) {
          await db
            .update(schema.inventoryLocations)
            .set({ isDefault: false })
            .where(eq(schema.inventoryLocations.branchId, body.branchId));
        }

        const [created] = await db
          .insert(schema.inventoryLocations)
          .values({
            tenantId,
            branchId: body.branchId,
            code,
            name,
            isDefault: Boolean(body.isDefault),
            isActive: body.isActive !== false
          })
          .returning();

        return {
          success: true,
          message: `Lokasi inventori "${created.name}" berhasil ditambahkan`,
          data: created
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        branchId: t.String(),
        code: t.String(),
        name: t.String(),
        isDefault: t.Optional(t.Boolean()),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tambah Lokasi Penyimpanan Inventori Baru pada Cabang"
      }
    }
  )

  .put(
    "/inventory-locations/:id",
    async ({ params, body, headers, set }) => {
      try {
        const [existing] = await db
          .select()
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.id, params.id))
          .limit(1);

        if (!existing) {
          set.status = 404;
          return { success: false, error: "Lokasi inventori tidak ditemukan" };
        }

        const scopeExisting = await verifyBranchScopeAccess(headers, existing.branchId, false);
        if (!scopeExisting.allowed) {
          set.status = scopeExisting.status || 403;
          return { success: false, error: scopeExisting.error };
        }

        const targetBranchId = body.branchId || existing.branchId;
        if (targetBranchId !== existing.branchId) {
          const scopeTarget = await verifyBranchScopeAccess(headers, targetBranchId, false);
          if (!scopeTarget.allowed) {
            set.status = scopeTarget.status || 403;
            return { success: false, error: scopeTarget.error };
          }
        }
        if (body.isDefault) {
          await db
            .update(schema.inventoryLocations)
            .set({ isDefault: false })
            .where(eq(schema.inventoryLocations.branchId, targetBranchId));
        }

        const updatePayload: Record<string, any> = {};
        if (body.branchId !== undefined) updatePayload.branchId = body.branchId;
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.isDefault !== undefined) updatePayload.isDefault = Boolean(body.isDefault);
        if (body.isActive !== undefined) updatePayload.isActive = Boolean(body.isActive);

        const [updated] = await db
          .update(schema.inventoryLocations)
          .set(updatePayload)
          .where(eq(schema.inventoryLocations.id, params.id))
          .returning();

        return {
          success: true,
          message: `Lokasi inventori "${updated.name}" berhasil diperbarui`,
          data: updated
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        branchId: t.Optional(t.String()),
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        isDefault: t.Optional(t.Boolean()),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Lokasi Penyimpanan Inventori"
      }
    }
  );
