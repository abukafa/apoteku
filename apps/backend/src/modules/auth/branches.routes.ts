import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq, asc } from "drizzle-orm";
import { assertTenantBranchQuota } from "../console/console-modules.service.js";
import { resolveRequestTenantContext } from "./tenant-host.js";
import {
  resolveActiveManagementTenant,
  verifyBranchScopeAccess
} from "./auth-scope.helpers.js";

const BRANCH_SELECT_FIELDS = {
  id: schema.branches.id,
  tenantId: schema.branches.tenantId,
  code: schema.branches.code,
  name: schema.branches.name,
  address: schema.branches.address,
  phone: schema.branches.phone,
  pharmacistName: schema.branches.pharmacistName,
  sipaNumber: schema.branches.sipaNumber,
  sipaExpiry: schema.branches.sipaExpiry,
  siaNumber: schema.branches.siaNumber,
  nib: schema.branches.nib,
  npwp: schema.branches.npwp,
  signatureUrl: schema.branches.signatureUrl,
  stampUrl: schema.branches.stampUrl,
  createdAt: schema.branches.createdAt
};

function normalizeStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v ?? "").trim()).filter(Boolean);
  if (typeof val === "string" && val.trim()) return [val.trim()];
  return [];
}

export const branchesRoutes = new Elysia({ name: "branches-routes" })
  // 5. GET ALL BRANCHES (BESERTA LOKASI INVENTORI PER CABANG)
  .get(
    "/branches",
    async ({ headers, query, set }) => {
      try {
        const queryHost = typeof query?.host === "string" ? query.host : undefined;
        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>,
          queryHost
        );

        if (tenantCtx.status === "blocked_unknown_subdomain") {
          set.status = 403;
          return {
            success: false,
            error: `Subdomain "${tenantCtx.subdomain}" tidak terdaftar`,
            data: []
          };
        }

        const headerTenantId = headers["x-tenant-id"];
        const filterTenantId =
          tenantCtx.tenant?.id ||
          (headerTenantId && /^[0-9a-fA-F-]{36}$/.test(headerTenantId) ? headerTenantId : null);

        const [branchList, locationList, branchShiftList] = await Promise.all([
          filterTenantId
            ? db
                .select(BRANCH_SELECT_FIELDS)
                .from(schema.branches)
                .where(eq(schema.branches.tenantId, filterTenantId))
                .orderBy(schema.branches.code)
            : db.select(BRANCH_SELECT_FIELDS).from(schema.branches).orderBy(schema.branches.code),
          db
            .select({
              id: schema.inventoryLocations.id,
              tenantId: schema.inventoryLocations.tenantId,
              branchId: schema.inventoryLocations.branchId,
              code: schema.inventoryLocations.code,
              name: schema.inventoryLocations.name,
              isDefault: schema.inventoryLocations.isDefault,
              isActive: schema.inventoryLocations.isActive
            })
            .from(schema.inventoryLocations)
            .orderBy(schema.inventoryLocations.code),
          db
            .select({
              id: schema.branchShifts.id,
              tenantId: schema.branchShifts.tenantId,
              branchId: schema.branchShifts.branchId,
              name: schema.branchShifts.name,
              startTime: schema.branchShifts.startTime,
              endTime: schema.branchShifts.endTime,
              sortOrder: schema.branchShifts.sortOrder,
              isActive: schema.branchShifts.isActive
            })
            .from(schema.branchShifts)
            .orderBy(
              asc(schema.branchShifts.sortOrder),
              asc(schema.branchShifts.startTime),
              asc(schema.branchShifts.name)
            )
        ]);

        const locationsByBranch = new Map<string, typeof locationList>();
        for (const loc of locationList) {
          const list = locationsByBranch.get(loc.branchId) || [];
          list.push(loc);
          locationsByBranch.set(loc.branchId, list);
        }

        const shiftsByBranch = new Map<string, typeof branchShiftList>();
        for (const sh of branchShiftList) {
          const list = shiftsByBranch.get(sh.branchId) || [];
          list.push(sh);
          shiftsByBranch.set(sh.branchId, list);
        }

        return {
          success: true,
          data: branchList.map((b) => {
            const pharmacists = Array.isArray(b.pharmacistName) ? b.pharmacistName.filter(Boolean) : [];
            const sipas = Array.isArray(b.sipaNumber) ? b.sipaNumber.filter(Boolean) : [];
            const shifts = shiftsByBranch.get(b.id) || [];
            return {
              id: b.id,
              tenantId: b.tenantId,
              code: b.code,
              name: b.name,
              address: b.address || "",
              phone: b.phone || "",
              pharmacistName: pharmacists,
              sipaNumber: sipas,
              sipaExpiry: b.sipaExpiry || "",
              siaNumber: b.siaNumber || "",
              sia: b.siaNumber || "",
              sipa: sipas[0] || "",
              nib: b.nib || "",
              npwp: b.npwp || "",
              signatureUrl: b.signatureUrl || "",
              stampUrl: b.stampUrl || "",
              createdAt: b.createdAt,
              locations: locationsByBranch.get(b.id) || [],
              shifts,
              shiftCount: shifts.filter((s) => s.isActive).length
            };
          })
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Daftar Seluruh Cabang Apotek & Titik Lokasi Inventori"
      }
    }
  )

  // 5b. CREATE NEW BRANCH (+ OPSIONAL LOKASI INVENTORI DEFAULT)
  .post(
    "/branches",
    async ({ body, headers, set }) => {
      try {
        const scope = await verifyBranchScopeAccess(headers, null, true);
        if (!scope.allowed) {
          set.status = scope.status || 403;
          return { success: false, error: scope.error };
        }

        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>
        );
        if (resolved.blocked) {
          set.status = 403;
          return {
            success: false,
            error: `Akses ditolak: subdomain "${resolved.subdomain}" tidak terdaftar atau tidak aktif.`
          };
        }

        let tenantId = resolved.tenant?.id;
        if (!tenantId) {
          const [firstTenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
          tenantId = firstTenant?.id;
        }
        if (!tenantId) {
          set.status = 400;
          return { success: false, error: "Tenant belum tersedia di database" };
        }

        const quotaCheck = await assertTenantBranchQuota(tenantId);
        if (!quotaCheck.allowed) {
          set.status = 403;
          return { success: false, error: quotaCheck.error };
        }

        const code = body.code.trim().toUpperCase();
        const name = body.name.trim();
        if (!code || !name) {
          set.status = 400;
          return { success: false, error: "Kode cabang dan nama cabang wajib diisi" };
        }

        const [createdBranch] = await db
          .insert(schema.branches)
          .values({
            tenantId,
            code,
            name,
            address: body.address?.trim() || null,
            phone: body.phone?.trim() || null,
            pharmacistName: normalizeStringArray(body.pharmacistName),
            sipaNumber: normalizeStringArray(body.sipaNumber),
            sipaExpiry: body.sipaExpiry?.trim() || null,
            siaNumber: body.siaNumber?.trim() || null,
            nib: body.nib?.trim() || null,
            npwp: body.npwp?.trim() || null,
            signatureUrl: body.signatureUrl?.trim() || null,
            stampUrl: body.stampUrl?.trim() || null
          })
          .returning();

        const createdLocations: any[] = [];
        if (body.createDefaultLocation !== false) {
          const locCode = (body.defaultLocationCode || `${code}-UTAMA`).trim().toUpperCase();
          const locName = (body.defaultLocationName || `Etalase & Gudang ${name}`).trim();
          const [loc] = await db
            .insert(schema.inventoryLocations)
            .values({
              tenantId,
              branchId: createdBranch.id,
              code: locCode,
              name: locName,
              isDefault: true,
              isActive: true
            })
            .returning();
          if (loc) createdLocations.push(loc);
        }

        return {
          success: true,
          message: `Cabang "${createdBranch.name}" berhasil ditambahkan`,
          data: {
            ...createdBranch,
            locations: createdLocations
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        code: t.String(),
        name: t.String(),
        address: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        pharmacistName: t.Optional(t.Array(t.String())),
        sipaNumber: t.Optional(t.Array(t.String())),
        sipaExpiry: t.Optional(t.String()),
        siaNumber: t.Optional(t.String()),
        nib: t.Optional(t.String()),
        npwp: t.Optional(t.String()),
        signatureUrl: t.Optional(t.String()),
        stampUrl: t.Optional(t.String()),
        createDefaultLocation: t.Optional(t.Boolean()),
        defaultLocationCode: t.Optional(t.String()),
        defaultLocationName: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tambah Cabang Baru Beserta Lokasi Inventori Utama"
      }
    }
  )

  // 5c. UPDATE BRANCH
  .put(
    "/branches/:id",
    async ({ params, body, headers, set }) => {
      try {
        const scope = await verifyBranchScopeAccess(headers, params.id, false);
        if (!scope.allowed) {
          set.status = scope.status || 403;
          return { success: false, error: scope.error };
        }
        const updatePayload: Record<string, any> = {};
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.address !== undefined) updatePayload.address = body.address.trim();
        if (body.phone !== undefined) updatePayload.phone = body.phone.trim();
        if (body.pharmacistName !== undefined) {
          updatePayload.pharmacistName = body.pharmacistName.map((v) => String(v ?? "").trim()).filter(Boolean);
        }
        if (body.sipaNumber !== undefined) {
          updatePayload.sipaNumber = body.sipaNumber.map((v) => String(v ?? "").trim()).filter(Boolean);
        }
        if (body.sipaExpiry !== undefined) updatePayload.sipaExpiry = body.sipaExpiry.trim() || null;
        if (body.siaNumber !== undefined) updatePayload.siaNumber = body.siaNumber.trim() || null;
        if (body.nib !== undefined) updatePayload.nib = body.nib.trim() || null;
        if (body.npwp !== undefined) updatePayload.npwp = body.npwp.trim() || null;
        if (body.signatureUrl !== undefined) updatePayload.signatureUrl = body.signatureUrl.trim() || null;
        if (body.stampUrl !== undefined) updatePayload.stampUrl = body.stampUrl.trim() || null;

        const [updated] = await db
          .update(schema.branches)
          .set(updatePayload)
          .where(eq(schema.branches.id, params.id))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Cabang tidak ditemukan" };
        }

        const branchLocations = await db
          .select()
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.branchId, updated.id))
          .orderBy(schema.inventoryLocations.code);

        return {
          success: true,
          message: `Cabang ${updated.name} berhasil diperbarui`,
          data: {
            ...updated,
            locations: branchLocations
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        address: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        pharmacistName: t.Optional(t.Array(t.String())),
        sipaNumber: t.Optional(t.Array(t.String())),
        sipaExpiry: t.Optional(t.String()),
        siaNumber: t.Optional(t.String()),
        nib: t.Optional(t.String()),
        npwp: t.Optional(t.String()),
        signatureUrl: t.Optional(t.String()),
        stampUrl: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Informasi Cabang Apotek"
      }
    }
  );
