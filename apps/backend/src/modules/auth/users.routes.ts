import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq, and, sql, inArray, asc } from "drizzle-orm";
import {
  resolveEffectivePermissions,
  isValidRole,
  type UserRole,
  extractDomainFromUrl,
  validateUsername,
  synthesizeUserEmail,
  isUserVisibleInTenantManagement,
  normalizeAllowedBranchIds
} from "@apoteku/core";
import { invalidateUserPermsCache } from "../../middleware/rbac.guard.js";
import { assertTenantUserQuota } from "../console/console-quota.service.js";
import {
  mergeDelegableCustomPermissions,
  resolveActiveManagementTenant,
  resolveCallerManageUsersAccess
} from "./auth-scope.helpers.js";
import { getUserAllowedBranches, syncUserAllowedBranches } from "./user-branches.helper.js";

export const usersRoutes = new Elysia({ name: "users-routes" })
  // 2. GET ALL USERS (Terisolasi ketat pada tenant & subdomain aktif, menyembunyikan SUPERADMIN & akun root domain)
  .get(
    "/users",
    async ({ headers, query, set }) => {
      try {
        const queryHost = typeof query?.host === "string" ? query.host : undefined;
        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>,
          queryHost
        );

        if (resolved.blocked) {
          set.status = 403;
          return { success: false, error: `Akses ditolak: subdomain "${resolved.subdomain}" tidak terdaftar atau tidak aktif.`, data: [] };
        }

        if (!resolved.tenant) {
          return { success: true, data: [] };
        }

        const activeTenant = resolved.tenant;
        const activeSubdomain = resolved.subdomain;
        const fallbackEmailDomain = activeSubdomain
          ? `${activeSubdomain}.${resolved.hostCtx.rootDomain}`
          : extractDomainFromUrl(activeTenant.website, "apoteku.id");

        const usersList = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            pin: schema.users.pin,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchId: schema.users.branchId,
            branchName: schema.branches.name
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(
            and(
              eq(schema.users.tenantId, activeTenant.id),
              sql`UPPER(${schema.users.role}) <> 'SUPERADMIN'`
            )
          )
          .orderBy(schema.users.fullName);

        const visibleUsers = usersList.filter((u) =>
          isUserVisibleInTenantManagement(
            { tenantId: u.tenantId, role: u.role, email: u.email },
            {
              tenantId: activeTenant.id,
              subdomain: activeSubdomain,
              rootDomains: resolved.rootDomains
            }
          )
        );

        const visibleIds = visibleUsers.map((u) => u.id);
        const userBranchRows =
          visibleIds.length > 0
            ? await db
                .select({
                  userId: schema.userBranches.userId,
                  branchId: schema.branches.id,
                  branchCode: schema.branches.code,
                  branchName: schema.branches.name
                })
                .from(schema.userBranches)
                .innerJoin(schema.branches, eq(schema.userBranches.branchId, schema.branches.id))
                .where(inArray(schema.userBranches.userId, visibleIds))
                .orderBy(asc(schema.branches.code))
            : [];

        const allowedByUser = new Map<string, Array<{ id: string; code: string; name: string }>>();
        for (const row of userBranchRows) {
          const arr = allowedByUser.get(row.userId) || [];
          arr.push({ id: row.branchId, code: row.branchCode, name: row.branchName });
          allowedByUser.set(row.userId, arr);
        }

        return {
          success: true,
          data: visibleUsers.map((u) => {
            const customUserPerms = (u.customPermissions as string[]) || [];
            const permissions = resolveEffectivePermissions(u.role as UserRole, customUserPerms);
            const multiBranches = allowedByUser.get(u.id) || [];
            const isMultiSpecific = multiBranches.length >= 2;
            const isAllAssigned = !isMultiSpecific && (!u.branchId || u.branchId === "ALL");
            return {
              id: u.id,
              tenantId: u.tenantId,
              username: u.username,
              fullName: u.fullName,
              email: u.email || `${u.username}@${fallbackEmailDomain}`,
              phone: u.phone || "081234567890",
              role: u.role,
              customPermissions: customUserPerms,
              permissions,
              branchId: isAllAssigned ? "ALL" : u.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : u.branchId,
              allowedBranchIds: isMultiSpecific ? multiBranches.map((b) => b.id) : [],
              allowedBranchCodes: isMultiSpecific ? multiBranches.map((b) => b.code) : [],
              branchAssignmentMode: isMultiSpecific ? "MULTI" : isAllAssigned ? "ALL" : "SINGLE",
              branchName: isMultiSpecific
                ? `${multiBranches.length} Cabang (${multiBranches.map((b) => b.code).join(", ")})`
                : isAllAssigned
                  ? "Semua Cabang"
                  : (u.branchName || activeTenant.name || "Cabang Apotek"),
              hasPin: Boolean(u.pin),
              avatarUrl: u.avatarUrl || undefined,
              isActive: u.isActive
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
        summary: "Daftar Pengguna & Pegawai pada Tenant Subdomain Aktif"
      }
    }
  )

  // 3. CREATE USER
  .post(
    "/users",
    async ({ body, headers, set }) => {
      try {
        const { isCallerOwnerOrSuper, callerHasManageUsers } =
          await resolveCallerManageUsersAccess(headers as Record<string, string | undefined>);

        if (!callerHasManageUsers) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda tidak memiliki wewenang menambah akun staf (settings:users:manage)."
          };
        }

        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>
        );
        if (resolved.blocked) {
          set.status = 403;
          return { success: false, error: `Akses ditolak: subdomain "${resolved.subdomain}" tidak terdaftar atau tidak aktif.` };
        }

        const tenant = resolved.tenant;
        if (!tenant) {
          set.status = 400;
          return { success: false, error: "Tenant aktif tidak ditemukan" };
        }

        const normalizedRole = String(body.role || "").trim().toUpperCase();
        if (!isValidRole(normalizedRole)) {
          set.status = 400;
          return { success: false, error: `Peran pengguna tidak valid: ${body.role}` };
        }
        if (normalizedRole === "SUPERADMIN") {
          set.status = 403;
          return {
            success: false,
            error: "Akun SUPERADMIN hanya dapat dikelola melalui Platform Console domain utama."
          };
        }
        if (!isCallerOwnerOrSuper && normalizedRole === "OWNER") {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Hanya Owner atau Super Admin yang dapat membuat akun dengan peran Owner."
          };
        }

        const usernameValidation = validateUsername(body.username);
        if (!usernameValidation.valid) {
          set.status = 400;
          return { success: false, error: usernameValidation.error || "Format username tidak valid" };
        }
        const username = usernameValidation.cleanUsername;

        const cleanAllowedIds = normalizeAllowedBranchIds(body.allowedBranchIds);
        let targetBranchId: string | null = !body.branchId || body.branchId === "ALL" ? null : body.branchId.trim();
        if (cleanAllowedIds.length >= 2) {
          targetBranchId =
            targetBranchId && cleanAllowedIds.includes(targetBranchId)
              ? targetBranchId
              : cleanAllowedIds[0];
        }
        if (targetBranchId) {
          const [branchRow] = await db
            .select({ id: schema.branches.id })
            .from(schema.branches)
            .where(and(eq(schema.branches.id, targetBranchId), eq(schema.branches.tenantId, tenant.id)))
            .limit(1);
          if (!branchRow) {
            set.status = 403;
            return { success: false, error: "Cabang penugasan tidak ditemukan atau bukan milik tenant ini." };
          }
        }
        const effectiveSecret = (body.password || body.pin || "123456").trim();
        const passwordHash = await Bun.password.hash(effectiveSecret, { algorithm: "argon2id" });

        const userQuotaCheck = await assertTenantUserQuota(tenant.id);
        if (!userQuotaCheck.allowed) {
          set.status = 403;
          return { success: false, error: userQuotaCheck.error };
        }

        const subdomainOrigin = resolved.subdomain
          ? `${resolved.hostCtx.protocol}://${resolved.subdomain}.${resolved.hostCtx.rootDomain}`
          : null;
        const staffEmail =
          body.email && body.email.includes("@")
            ? body.email.trim().toLowerCase()
            : synthesizeUserEmail(
                username,
                tenant.website || subdomainOrigin,
                resolved.subdomain ? `${resolved.subdomain}.${resolved.hostCtx.rootDomain}` : "apoteku.id"
              );

        const created = await db.transaction(async (tx) => {
          const [inserted] = await tx
            .insert(schema.users)
            .values({
              tenantId: tenant.id,
              branchId: targetBranchId,
              username,
              fullName: body.fullName.trim(),
              email: staffEmail,
              phone: body.phone,
              role: normalizedRole,
              pin: body.pin || "123456",
              passwordHash,
              avatarUrl: body.avatarUrl,
              isActive: true
            })
            .returning();

          if (cleanAllowedIds.length >= 2) {
            await syncUserAllowedBranches(tx, tenant.id, inserted.id, targetBranchId, cleanAllowedIds);
          }
          return inserted;
        });

        const allowedBranches = cleanAllowedIds.length >= 2 ? await getUserAllowedBranches(created.id) : [];
        const isMultiCreated = allowedBranches.length >= 2;

        return {
          success: true,
          message: `Pengguna ${created.fullName} (${created.email}) berhasil ditambahkan`,
          data: {
            ...created,
            branchId: targetBranchId ? created.branchId : "ALL",
            assignedBranchId: targetBranchId ? created.branchId : "ALL",
            allowedBranchIds: isMultiCreated ? allowedBranches.map((b) => b.id) : [],
            allowedBranchCodes: isMultiCreated ? allowedBranches.map((b) => b.code) : [],
            branchAssignmentMode: isMultiCreated ? "MULTI" : targetBranchId ? "SINGLE" : "ALL",
            branchName: isMultiCreated
              ? `${allowedBranches.length} Cabang (${allowedBranches.map((b) => b.code).join(", ")})`
              : targetBranchId
                ? "Cabang Apotek"
                : "Semua Cabang"
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        username: t.String(),
        fullName: t.String(),
        password: t.Optional(t.String()),
        email: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        role: t.String(),
        pin: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String())),
        allowedBranchIds: t.Optional(t.Array(t.String())),
        avatarUrl: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tambah Pengguna Pegawai Baru"
      }
    }
  )

  // 3b. UPDATE USER (UBAH ROLE / CABANG / STATUS / HAK AKSES)
  .put(
    "/users/:id",
    async ({ params, body, headers, set }) => {
      try {
        const { callerId, isCallerOwnerOrSuper, callerHasManageUsers } =
          await resolveCallerManageUsersAccess(headers as Record<string, string | undefined>);

        if (!callerHasManageUsers) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda tidak memiliki wewenang mengubah data dan hak akses staf (settings:users:manage)."
          };
        }

        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>
        );
        if (resolved.blocked) {
          set.status = 403;
          return { success: false, error: `Akses ditolak: subdomain "${resolved.subdomain}" tidak terdaftar atau tidak aktif.` };
        }

        const [existingTarget] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions
          })
          .from(schema.users)
          .where(eq(schema.users.id, params.id))
          .limit(1);

        if (!existingTarget) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        // Isolasi lintas tenant: jangan izinkan modifikasi user tenant lain atau SUPERADMIN platform dari halaman tenant
        const isSelfEdit = callerId === existingTarget.id;
        if (
          !isSelfEdit &&
          (String(existingTarget.role || "").toUpperCase() === "SUPERADMIN" ||
            !resolved.tenant ||
            existingTarget.tenantId !== resolved.tenant.id)
        ) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda hanya dapat mengelola pengguna yang terdaftar pada tenant ini."
          };
        }

        // Pengaman anti privilege-escalation: user delegasi non-Owner tidak boleh memodifikasi akun Owner/Superadmin
        if (!isCallerOwnerOrSuper && (existingTarget.role === "SUPERADMIN" || existingTarget.role === "OWNER")) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Hanya Owner atau Super Admin yang dapat mengubah akun Owner/Super Admin."
          };
        }

        const updateData: Record<string, any> = {};
        if (body.role !== undefined) {
          const normalizedRole = body.role.trim().toUpperCase();
          if (!isValidRole(normalizedRole)) {
            set.status = 400;
            return { success: false, error: `Peran pengguna tidak valid: ${body.role}` };
          }
          if (!isCallerOwnerOrSuper && (normalizedRole === "SUPERADMIN" || normalizedRole === "OWNER")) {
            set.status = 403;
            return {
              success: false,
              error: "Akses ditolak: Hanya Owner atau Super Admin yang dapat menetapkan peran Owner/Super Admin."
            };
          }
          updateData.role = normalizedRole;
        }

        let resolvedBranchName: string | null = null;
        if (body.branchId !== undefined) {
          const rawBranch = typeof body.branchId === "string" ? body.branchId.trim() : "";
          if (!rawBranch || rawBranch.toUpperCase() === "ALL") {
            updateData.branchId = null;
            resolvedBranchName = "Semua Cabang";
          } else {
            const [targetBranch] = await db
              .select({ id: schema.branches.id, name: schema.branches.name })
              .from(schema.branches)
              .where(
                existingTarget.tenantId
                  ? and(eq(schema.branches.id, rawBranch), eq(schema.branches.tenantId, existingTarget.tenantId))
                  : eq(schema.branches.id, rawBranch)
              )
              .limit(1);
            if (!targetBranch) {
              set.status = 403;
              return { success: false, error: "Cabang tujuan tidak ditemukan atau bukan milik tenant pengguna ini." };
            }
            updateData.branchId = targetBranch.id;
            resolvedBranchName = targetBranch.name;
          }
        }
        if (body.fullName !== undefined) updateData.fullName = body.fullName.trim();
        if (body.email !== undefined) updateData.email = body.email.trim();
        if (body.phone !== undefined) updateData.phone = body.phone.trim();
        if (body.pin !== undefined) updateData.pin = body.pin.trim();
        if (body.password !== undefined && body.password.trim().length >= 6) {
          updateData.passwordHash = await Bun.password.hash(body.password.trim(), { algorithm: "argon2id" });
        }
        if (body.isActive !== undefined) {
          if (body.isActive === true && existingTarget.tenantId) {
            const [curStatus] = await db
              .select({ isActive: schema.users.isActive })
              .from(schema.users)
              .where(eq(schema.users.id, existingTarget.id))
              .limit(1);
            if (curStatus && !curStatus.isActive) {
              const reactivateQuota = await assertTenantUserQuota(existingTarget.tenantId);
              if (!reactivateQuota.allowed) {
                set.status = 403;
                return { success: false, error: reactivateQuota.error };
              }
            }
          }
          updateData.isActive = body.isActive;
        }
        if (body.customPermissions !== undefined) {
          updateData.customPermissions = mergeDelegableCustomPermissions(
            body.customPermissions,
            existingTarget.customPermissions,
            isCallerOwnerOrSuper
          );
        }

        const hasAllowedBranchUpdate = body.allowedBranchIds !== undefined;
        const cleanAllowedIds = hasAllowedBranchUpdate
          ? normalizeAllowedBranchIds(body.allowedBranchIds)
          : [];
        if (hasAllowedBranchUpdate && cleanAllowedIds.length >= 2) {
          const preferredDefault =
            typeof body.branchId === "string" && cleanAllowedIds.includes(body.branchId.trim())
              ? body.branchId.trim()
              : cleanAllowedIds[0];
          updateData.branchId = preferredDefault;
        }

        if (Object.keys(updateData).length === 0 && !hasAllowedBranchUpdate) {
          set.status = 400;
          return { success: false, error: "Tidak ada data perubahan yang dikirimkan." };
        }

        const updated = await db.transaction(async (tx) => {
          let row: any;
          if (Object.keys(updateData).length > 0) {
            const [res] = await tx
              .update(schema.users)
              .set(updateData)
              .where(eq(schema.users.id, params.id))
              .returning();
            row = res;
          } else {
            const [res] = await tx
              .select()
              .from(schema.users)
              .where(eq(schema.users.id, params.id))
              .limit(1);
            row = res;
          }

          if (row && (hasAllowedBranchUpdate || body.branchId !== undefined)) {
            const nextAllowed = hasAllowedBranchUpdate ? cleanAllowedIds : [];
            if (existingTarget.tenantId) {
              await syncUserAllowedBranches(
                tx,
                existingTarget.tenantId,
                params.id,
                row.branchId || null,
                nextAllowed
              );
            }
          }
          return row;
        });

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        invalidateUserPermsCache(params.id);

        const customUserPerms = (updated.customPermissions as string[]) || [];
        const permissions = resolveEffectivePermissions(updated.role as UserRole, customUserPerms);
        const allowedBranches = await getUserAllowedBranches(updated.id);
        const isMultiSpecific = allowedBranches.length >= 2;
        const isAllAssigned = !isMultiSpecific && (!updated.branchId || updated.branchId === "ALL");

        if (!resolvedBranchName && !isAllAssigned && !isMultiSpecific && updated.branchId) {
          const [br] = await db
            .select({ name: schema.branches.name })
            .from(schema.branches)
            .where(eq(schema.branches.id, updated.branchId))
            .limit(1);
          resolvedBranchName = br?.name || "Cabang Apotek";
        }

        const { passwordHash: _passwordHash, pin: _pin, ...safeUser } = updated;

        return {
          success: true,
          message: `Hak akses / data pengguna ${updated.fullName} berhasil diperbarui`,
          data: {
            ...safeUser,
            hasPin: Boolean(_pin),
            branchId: isAllAssigned ? "ALL" : updated.branchId,
            assignedBranchId: isAllAssigned ? "ALL" : updated.branchId,
            allowedBranchIds: isMultiSpecific ? allowedBranches.map((b) => b.id) : [],
            allowedBranchCodes: isMultiSpecific ? allowedBranches.map((b) => b.code) : [],
            branchAssignmentMode: isMultiSpecific ? "MULTI" : isAllAssigned ? "ALL" : "SINGLE",
            branchName: isMultiSpecific
              ? `${allowedBranches.length} Cabang (${allowedBranches.map((b) => b.code).join(", ")})`
              : isAllAssigned
                ? "Semua Cabang"
                : (resolvedBranchName || "Cabang Apotek"),
            customPermissions: customUserPerms,
            permissions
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
        role: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String())),
        allowedBranchIds: t.Optional(t.Array(t.String())),
        fullName: t.Optional(t.String()),
        email: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        pin: t.Optional(t.String()),
        password: t.Optional(t.String()),
        isActive: t.Optional(t.Boolean()),
        customPermissions: t.Optional(t.Array(t.String()))
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Role / Hak Akses Pengguna"
      }
    }
  )

  // 3c. DELETE USER
  .delete(
    "/users/:id",
    async ({ params, headers, set }) => {
      try {
        const { isCallerOwnerOrSuper, callerHasManageUsers } =
          await resolveCallerManageUsersAccess(headers as Record<string, string | undefined>);

        if (!callerHasManageUsers) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda tidak memiliki wewenang menghapus akun staf (settings:users:manage)."
          };
        }

        const resolved = await resolveActiveManagementTenant(
          headers as Record<string, string | undefined>
        );
        if (resolved.blocked) {
          set.status = 403;
          return { success: false, error: `Akses ditolak: subdomain "${resolved.subdomain}" tidak terdaftar atau tidak aktif.` };
        }

        const [target] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            role: schema.users.role
          })
          .from(schema.users)
          .where(eq(schema.users.id, params.id))
          .limit(1);

        if (!target) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        if (
          String(target.role || "").toUpperCase() === "SUPERADMIN" ||
          !resolved.tenant ||
          target.tenantId !== resolved.tenant.id
        ) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda tidak dapat menghapus akun SUPERADMIN platform atau pengguna tenant lain."
          };
        }

        if (!isCallerOwnerOrSuper && target.role === "OWNER") {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Hanya Owner atau Super Admin yang dapat menghapus akun Owner."
          };
        }

        const [deleted] = await db
          .delete(schema.users)
          .where(eq(schema.users.id, params.id))
          .returning();

        if (!deleted) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        invalidateUserPermsCache(params.id);

        return {
          success: true,
          message: `Pengguna ${deleted.fullName} berhasil dihapus`
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Hapus Pengguna dari Sistem"
      }
    }
  );
