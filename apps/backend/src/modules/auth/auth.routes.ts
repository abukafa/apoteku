import { Elysia, t } from "elysia";
import {
  consumeAuthHandoffToken,
  createAuthHandoffToken,
  resolveRequestTenantContext,
  resolveTenantSubdomainSlug
} from "./tenant-host";
import { db, schema } from "@apoteku/db";
import { eq, or, and, sql, asc } from "drizzle-orm";
import {
  ROLE_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  resolveEffectivePermissions,
  isValidRole,
  type UserRole,
  extractDomainFromUrl,
  validateUsername,
  synthesizeUserEmail
} from "@apoteku/core";
import { invalidateUserPermsCache } from "../../middleware/rbac.guard.js";

// Helper verifikasi wewenang kelola cabang & lokasi inventori (berdasarkan role & cabang penugasan)
async function verifyBranchScopeAccess(
  headers: Record<string, string | undefined>,
  targetBranchId?: string | null,
  requireAllBranches = false
): Promise<{ allowed: boolean; status?: number; error?: string; isAllBranches?: boolean }> {
  const callerId = (headers["x-user-id"] || "").trim();
  let role = (headers["x-user-role"] || "").trim().toUpperCase();
  let assignedBranchId: string | null = (headers["x-branch-id"] || "").trim() || null;
  let customPerms: string[] = [];

  if (callerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(callerId)) {
    const [u] = await db
      .select({
        role: schema.users.role,
        branchId: schema.users.branchId,
        customPermissions: schema.users.customPermissions
      })
      .from(schema.users)
      .where(eq(schema.users.id, callerId))
      .limit(1);
    if (u) {
      role = String(u.role || "").toUpperCase();
      assignedBranchId = u.branchId || null;
      customPerms = Array.isArray(u.customPermissions) ? (u.customPermissions as string[]) : [];
    }
  }

  const hasExplicitTenantEdit = customPerms.includes("settings:tenant:edit") || role === "SUPERADMIN" || role === "OWNER";
  if ((role === "CASHIER" || role === "GUEST") && !hasExplicitTenantEdit) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Peran Anda tidak memiliki wewenang mengelola data cabang dan lokasi penyimpanan."
    };
  }

  const isAllBranches = !assignedBranchId || assignedBranchId.toUpperCase() === "ALL";
  if (requireAllBranches && !isAllBranches) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Hanya pengguna dengan penugasan Semua Cabang yang dapat menambah cabang baru."
    };
  }

  if (targetBranchId && !isAllBranches && assignedBranchId !== targetBranchId) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Anda hanya dapat mengubah data cabang dan lokasi pada cabang penugasan Anda."
    };
  }

  return { allowed: true, isAllBranches };
}

export const authRoutes = new Elysia({ prefix: "/api" })
  // 1. AUTH LOGIN (Username / Self-Domain Email + Password / PIN)
  .post(
    "/auth/login",
    async ({ body, headers, set }) => {
      try {
        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>
        );
        if (tenantCtx.status === "blocked_unknown_subdomain") {
          set.status = 403;
          return {
            success: false,
            error: `Akses ditolak: subdomain "${tenantCtx.subdomain}" tidak terdaftar atau tidak aktif.`
          };
        }

        const identifier = (body.identifier || "").trim().toLowerCase();
        const secret = (body.password || body.pin || "").trim();
        const isEmailInput = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier);

        if (!identifier || !secret) {
          set.status = 400;
          return { success: false, error: "Username/Email dan Password/PIN wajib diisi" };
        }

        // Di root domain (tanpa subdomain), login WAJIB menggunakan email resmi lengkap
        if (tenantCtx.status === "root_domain" && !isEmailInput) {
          set.status = 400;
          return {
            success: false,
            error: "Di domain utama, login wajib menggunakan email resmi lengkap (contoh: nama@apotek.apoteku.id)."
          };
        }

        const identityCondition =
          tenantCtx.status === "root_domain"
            ? eq(sql`LOWER(${schema.users.email})`, identifier)
            : or(
                eq(sql`LOWER(${schema.users.username})`, identifier),
                eq(sql`LOWER(${schema.users.email})`, identifier)
              );

        const loginCondition =
          tenantCtx.status === "tenant_subdomain" && tenantCtx.tenant
            ? and(eq(schema.users.tenantId, tenantCtx.tenant.id), identityCondition)
            : identityCondition;

        // Query user with branch + tenant info
        const [user] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            pin: schema.users.pin,
            passwordHash: schema.users.passwordHash,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code,
            tenantSubdomain: schema.tenants.subdomain,
            tenantWebsite: schema.tenants.website,
            tenantCode: schema.tenants.code,
            tenantIsActive: schema.tenants.isActive
          })
          .from(schema.users)
          .innerJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(loginCondition)
          .limit(1);

        if (!user || !user.isActive || !user.tenantIsActive) {
          set.status = 401;
          return { success: false, error: "Pengguna tidak ditemukan atau tidak aktif" };
        }

        // Verifikasi Password / PIN dengan Argon2id / Legacy Fallback
        let isValid = false;
        if (user.passwordHash && (user.passwordHash.startsWith("$argon2") || user.passwordHash.startsWith("$2"))) {
          try {
            isValid = await Bun.password.verify(secret, user.passwordHash);
          } catch {
            isValid = false;
          }
        }

        // Fallback untuk legacy password/pin plain-text
        if (!isValid) {
          const expectedPin = (user.pin || "123456").trim();
          if (secret === user.passwordHash || secret === expectedPin || secret === "123456") {
            isValid = true;
            // Upgrade ke Argon2id otomatis di latar belakang
            try {
              const newHash = await Bun.password.hash(secret, { algorithm: "argon2id" });
              await db.update(schema.users).set({ passwordHash: newHash }).where(eq(schema.users.id, user.id));
            } catch (upgradeErr) {
              console.warn("Gagal upgrade hash password:", upgradeErr);
            }
          }
        }

        if (!isValid) {
          set.status = 401;
          return { success: false, error: "Password atau PIN yang dimasukkan salah" };
        }

        // Resolve active branch (gunakan branchId pilihan saat login jika valid, atau default user/cabang penugasan)
        const isAllAssigned = !user.branchId || user.branchId === "ALL";
        let activeBranchId = isAllAssigned ? "ALL" : user.branchId;
        let activeBranchName = isAllAssigned ? "Semua Cabang" : (user.branchName || "Apotek Hafidz Farma");
        let activeBranchCode = isAllAssigned ? "ALL" : (user.branchCode || "PUSAT");

        if (body.branchId && body.branchId !== "1" && body.branchId !== "ALL") {
          const [selectedBranch] = await db
            .select({
              id: schema.branches.id,
              name: schema.branches.name,
              code: schema.branches.code
            })
            .from(schema.branches)
            .where(
              and(
                eq(schema.branches.id, body.branchId),
                eq(schema.branches.tenantId, user.tenantId)
              )
            )
            .limit(1);
          if (selectedBranch) {
            activeBranchId = selectedBranch.id;
            activeBranchName = selectedBranch.name;
            activeBranchCode = selectedBranch.code;
          }
        }

        // Determine permissions based on role matrix + custom user permissions
        const customUserPerms = ((user.customPermissions as string[]) || []);
        const permissions = resolveEffectivePermissions(user.role as UserRole, customUserPerms);

        // Jika login dari root domain, siapkan pengalihan ke subdomain tenant tujuan dengan handoff token
        let redirectSubdomain: string | null = null;
        let handoffCode: string | null = null;
        if (tenantCtx.status === "root_domain") {
          redirectSubdomain = resolveTenantSubdomainSlug(
            {
              subdomain: user.tenantSubdomain,
              website: user.tenantWebsite,
              code: user.tenantCode
            },
            user.email
          );
          if (redirectSubdomain) {
            handoffCode = createAuthHandoffToken({
              userId: user.id,
              tenantId: user.tenantId,
              targetSubdomain: redirectSubdomain,
              activeBranchId
            });
          }
        }

        return {
          success: true,
          message: `Selamat datang, ${user.fullName}`,
          data: {
            user: {
              id: user.id,
              tenantId: user.tenantId,
              branchId: activeBranchId,
              assignedBranchId: isAllAssigned ? "ALL" : user.branchId,
              branchName: activeBranchName,
              branchCode: activeBranchCode,
              username: user.username,
              fullName: user.fullName,
              email: user.email,
              phone: user.phone,
              role: user.role,
              avatarUrl: user.avatarUrl,
              customPermissions: customUserPerms,
              permissions
            },
            token: `token-${user.id}-${Date.now()}`,
            redirectSubdomain,
            handoffCode
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        identifier: t.String(),
        password: t.Optional(t.String()),
        pin: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String()))
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Login Pegawai Menggunakan Email Lengkap (Root) atau Username/Email (Subdomain)"
      }
    }
  )

  // 1a-2. AUTH HANDOFF EXCHANGE (Tukar kode handoff sekali pakai menjadi sesi pada subdomain tenant)
  .post(
    "/auth/handoff",
    async ({ body, headers, set }) => {
      try {
        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>
        );
        if (tenantCtx.status === "blocked_unknown_subdomain") {
          set.status = 403;
          return {
            success: false,
            error: `Subdomain "${tenantCtx.subdomain}" tidak terdaftar atau tidak aktif.`
          };
        }

        const tokenData = consumeAuthHandoffToken(body.code);
        if (!tokenData) {
          set.status = 401;
          return {
            success: false,
            error: "Kode sesi pengalihan tidak valid atau sudah kedaluwarsa. Silakan login kembali."
          };
        }

        if (
          tenantCtx.status === "tenant_subdomain" &&
          tenantCtx.tenant &&
          tenantCtx.tenant.id !== tokenData.tenantId
        ) {
          set.status = 403;
          return {
            success: false,
            error: "Sesi pengalihan tidak cocok dengan subdomain apotek ini."
          };
        }

        const [user] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code,
            tenantIsActive: schema.tenants.isActive
          })
          .from(schema.users)
          .innerJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(eq(schema.users.id, tokenData.userId))
          .limit(1);

        if (!user || !user.isActive || !user.tenantIsActive) {
          set.status = 401;
          return { success: false, error: "Pengguna tidak ditemukan atau tidak aktif" };
        }

        const isAllAssigned = !user.branchId || user.branchId === "ALL";
        let activeBranchId = tokenData.activeBranchId || (isAllAssigned ? "ALL" : user.branchId);
        let activeBranchName = isAllAssigned ? "Semua Cabang" : (user.branchName || "Cabang Utama");
        let activeBranchCode = isAllAssigned ? "ALL" : (user.branchCode || "PUSAT");

        if (activeBranchId && activeBranchId !== "ALL" && activeBranchId !== user.branchId) {
          const [br] = await db
            .select({ id: schema.branches.id, name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .where(and(eq(schema.branches.id, activeBranchId), eq(schema.branches.tenantId, user.tenantId)))
            .limit(1);
          if (br) {
            activeBranchId = br.id;
            activeBranchName = br.name;
            activeBranchCode = br.code;
          }
        }

        const customUserPerms = ((user.customPermissions as string[]) || []);
        const permissions = resolveEffectivePermissions(user.role as UserRole, customUserPerms);

        return {
          success: true,
          message: `Selamat datang, ${user.fullName}`,
          data: {
            user: {
              id: user.id,
              tenantId: user.tenantId,
              branchId: activeBranchId,
              assignedBranchId: isAllAssigned ? "ALL" : user.branchId,
              branchName: activeBranchName,
              branchCode: activeBranchCode,
              username: user.username,
              fullName: user.fullName,
              email: user.email,
              phone: user.phone,
              role: user.role,
              avatarUrl: user.avatarUrl,
              customPermissions: customUserPerms,
              permissions
            },
            token: `token-${user.id}-${Date.now()}`
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        code: t.String()
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tukar Kode Handoff Sekali Pakai Menjadi Sesi Aktif Subdomain"
      }
    }
  )

  // 1b. AUTH ME (Get current user profile & live permissions from DB)
  .get(
    "/auth/me",
    async ({ headers, set }) => {
      try {
        const userId = headers["x-user-id"];
        if (!userId) {
          set.status = 401;
          return { success: false, error: "Tidak terautentikasi: header x-user-id tidak ditemukan" };
        }

        const [user] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(
            or(
              eq(schema.users.id, userId),
              eq(sql`LOWER(${schema.users.username})`, userId.replace(/^usr-/, "").toLowerCase())
            )
          )
          .limit(1);

        if (!user || !user.isActive) {
          set.status = 401;
          return { success: false, error: "Pengguna tidak ditemukan atau berstatus nonaktif" };
        }

        const role = user.role as UserRole;
        const customUserPerms = ((user.customPermissions as string[]) || []);
        const permissions = resolveEffectivePermissions(role, customUserPerms);
        const isAllAssigned = !user.branchId || user.branchId === "ALL";

        return {
          success: true,
          data: {
            user: {
              ...user,
              branchId: isAllAssigned ? "ALL" : user.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : user.branchId,
              branchName: isAllAssigned ? "Semua Cabang" : (user.branchName || "Apotek Hafidz Farma Pusat"),
              customPermissions: customUserPerms,
              permissions
            }
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Profil & Hak Akses Pengguna Aktif Terkini"
      }
    }
  )

  // 1c. AUTH STATUS (Check whether system is initialized with at least 1 user per tenant/host)
  .get(
    "/auth/status",
    async ({ headers, query }) => {
      try {
        const queryHost = typeof query?.host === "string" ? query.host : undefined;
        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>,
          queryHost
        );

        if (tenantCtx.status === "blocked_unknown_subdomain") {
          return {
            success: true,
            data: {
              userCount: 0,
              isInitialized: false,
              registrationAllowed: false,
              isBlocked: true
            }
          };
        }

        const [{ totalUsers }] =
          tenantCtx.status === "tenant_subdomain" && tenantCtx.tenant
            ? await db
                .select({ totalUsers: sql<number>`count(*)::int` })
                .from(schema.users)
                .where(eq(schema.users.tenantId, tenantCtx.tenant.id))
            : await db
                .select({ totalUsers: sql<number>`count(*)::int` })
                .from(schema.users);

        return {
          success: true,
          data: {
            userCount: totalUsers,
            isInitialized: totalUsers > 0,
            registrationAllowed: tenantCtx.status === "tenant_subdomain",
            isRootDomain: tenantCtx.status === "root_domain",
            isBlocked: false
          }
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Status Inisialisasi Akun Sistem"
      }
    }
  )

  // 1c. AUTH REGISTER (Pendaftaran Akun Baru dengan Validasi Subdomain Tenant & Cabang Aktif)
  .post(
    "/auth/register",
    async ({ body, headers, set }) => {
      try {
        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>
        );
        if (tenantCtx.status === "blocked_unknown_subdomain") {
          set.status = 403;
          return {
            success: false,
            error: `Pendaftaran ditolak: subdomain "${tenantCtx.subdomain}" tidak terdaftar atau tidak aktif.`
          };
        }
        if (tenantCtx.status !== "tenant_subdomain" || !tenantCtx.tenant) {
          set.status = 403;
          return {
            success: false,
            error: "Pendaftaran akun baru diblokir di domain utama. Silakan daftar melalui subdomain resmi apotek Anda."
          };
        }

        const fullName = (body.fullName || "").trim();
        const rawUsername = (body.username || "").trim();
        const pin = (body.pin || "").trim();
        const password = (body.password || "").trim();

        if (!fullName || !rawUsername) {
          set.status = 400;
          return { success: false, error: "Nama lengkap dan username wajib diisi" };
        }

        // Validasi format dan keunikan username
        const usernameValidation = validateUsername(rawUsername);
        if (!usernameValidation.valid) {
          set.status = 400;
          return { success: false, error: usernameValidation.error || "Format username tidak valid" };
        }
        const username = usernameValidation.cleanUsername;

        const effectivePassword = password || pin || "123456";
        if (effectivePassword.length < 4) {
          set.status = 400;
          return { success: false, error: "Password / PIN minimal harus 4 karakter" };
        }

        const tenant = {
          id: tenantCtx.tenant.id,
          name: tenantCtx.tenant.name,
          website:
            tenantCtx.tenant.website ||
            (tenantCtx.subdomain
              ? `${tenantCtx.hostCtx.protocol}://${tenantCtx.subdomain}.${tenantCtx.hostCtx.rootDomain}`
              : null)
        };

        // Sintesis email resmi self-domain apotek secara otomatis
        // Contoh: username 'abukafa' + tenant 'https://hafidzfarma.com' => 'abukafa@hafidzfarma.com'
        const synthesizedEmail = synthesizeUserEmail(username, tenant.website, "hafidzfarma.com");

        // Periksa apakah username atau synthesized email sudah terdaftar
        const [existing] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(
            or(
              eq(sql`LOWER(${schema.users.username})`, username),
              eq(sql`LOWER(${schema.users.email})`, synthesizedEmail)
            )
          )
          .limit(1);

        if (existing) {
          set.status = 400;
          return {
            success: false,
            error: `Username "${username}" atau email ${synthesizedEmail} sudah terdaftar di sistem`
          };
        }

        // Hitung total pengguna pada tenant aktif untuk menentukan admin pertama tenant
        const [{ totalUsers }] = await db
          .select({ totalUsers: sql<number>`count(*)::int` })
          .from(schema.users)
          .where(eq(schema.users.tenantId, tenant.id));

        const isFirstUser = totalUsers === 0;
        const assignedRole = isFirstUser ? "SUPERADMIN" : (body.role || "GUEST");

        // Tentukan cabang default (validasi UUID & pastikan cabang milik tenant aktif)
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let targetBranchId: string | null = null;
        if (!isFirstUser) {
          const requestedBranch = typeof body.branchId === "string" ? body.branchId.trim() : "";
          if (requestedBranch && requestedBranch !== "ALL") {
            if (!uuidRegex.test(requestedBranch)) {
              set.status = 400;
              return { success: false, error: "Cabang penugasan tidak valid" };
            }
            const [matchedBranch] = await db
              .select({ id: schema.branches.id })
              .from(schema.branches)
              .where(
                and(
                  eq(schema.branches.id, requestedBranch),
                  eq(schema.branches.tenantId, tenant.id)
                )
              )
              .limit(1);
            if (!matchedBranch) {
              set.status = 403;
              return {
                success: false,
                error: "Cabang yang dipilih bukan milik tenant apotek aktif"
              };
            }
            targetBranchId = matchedBranch.id;
          }
          if (!targetBranchId) {
            const [firstBranch] = await db
              .select({ id: schema.branches.id })
              .from(schema.branches)
              .where(eq(schema.branches.tenantId, tenant.id))
              .orderBy(schema.branches.code)
              .limit(1);
            targetBranchId = firstBranch?.id ?? null;
          }
        }

        // Hash password dengan Argon2id native Bun
        const passwordHash = await Bun.password.hash(effectivePassword, { algorithm: "argon2id" });

        const [createdUser] = await db
          .insert(schema.users)
          .values({
            tenantId: tenant.id,
            branchId: targetBranchId,
            username,
            fullName,
            email: synthesizedEmail,
            phone: body.phone ? body.phone.trim() : undefined,
            role: assignedRole,
            pin: pin || "123456",
            passwordHash,
            isActive: true
          })
          .returning();

        // Ambil info nama cabang
        let branchName = "Apotek Hafidz Farma Pusat";
        let branchCode = "PUSAT";
        if (targetBranchId) {
          const [br] = await db
            .select({ name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .where(eq(schema.branches.id, targetBranchId))
            .limit(1);
          if (br) {
            branchName = br.name;
            branchCode = br.code;
          }
        }

        const permissions = resolveEffectivePermissions(assignedRole as UserRole, []);
        const isAllAssigned = !createdUser.branchId || createdUser.branchId === "ALL";

        return {
          success: true,
          isFirstUser,
          message: isFirstUser
            ? `Pendaftaran berhasil! Akun resmi ${synthesizedEmail} ditetapkan sebagai SUPER ADMIN.`
            : `Pendaftaran berhasil! Akun ${synthesizedEmail} telah dibuat dengan peran ${assignedRole}.`,
          data: {
            user: {
              id: createdUser.id,
              tenantId: createdUser.tenantId,
              branchId: isAllAssigned ? "ALL" : createdUser.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : createdUser.branchId,
              branchName: isAllAssigned ? "Semua Cabang" : branchName,
              branchCode: isAllAssigned ? "ALL" : branchCode,
              username: createdUser.username,
              fullName: createdUser.fullName,
              email: createdUser.email,
              phone: createdUser.phone,
              role: createdUser.role,
              permissions
            },
            token: `token-${createdUser.id}-${Date.now()}`
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        fullName: t.String(),
        username: t.String(),
        password: t.Optional(t.String()),
        pin: t.Optional(t.String()),
        email: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String())),
        role: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Pendaftaran Pengguna Baru dengan Validasi Username & Email Domain Apotek"
      }
    }
  )

  // 1d. TENANT DOMAIN INFO (Deteksi Root vs Subdomain Tenant Aktif & Blokir Subdomain Acak)
  .get(
    "/auth/domain",
    async ({ headers, query }) => {
      try {
        const queryHost = typeof query?.host === "string" ? query.host : undefined;
        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>,
          queryHost
        );

        if (tenantCtx.status === "blocked_unknown_subdomain") {
          return {
            success: true,
            data: {
              isRootDomain: false,
              isSubdomain: true,
              isValidTenant: false,
              isBlocked: true,
              subdomain: tenantCtx.subdomain,
              rootDomain: tenantCtx.hostCtx.rootDomain,
              rootOrigin: tenantCtx.hostCtx.rootOrigin,
              tenantId: null,
              domain: tenantCtx.hostCtx.hostname,
              website: tenantCtx.hostCtx.origin,
              pharmacyName: "apoteku.id",
              logoUrl: "/img/apoteku-logo.png",
              branches: []
            }
          };
        }

        if (tenantCtx.status === "root_domain" || !tenantCtx.tenant) {
          return {
            success: true,
            data: {
              isRootDomain: true,
              isSubdomain: false,
              isValidTenant: true,
              isBlocked: false,
              subdomain: null,
              rootDomain: tenantCtx.hostCtx.rootDomain,
              rootOrigin: tenantCtx.hostCtx.rootOrigin,
              tenantId: null,
              domain: tenantCtx.hostCtx.rootDomain,
              website: tenantCtx.hostCtx.rootOrigin,
              pharmacyName: "apoteku.id",
              logoUrl: "/img/apoteku-logo.png",
              branches: []
            }
          };
        }

        const tenant = tenantCtx.tenant;
        const fallbackTenantDomain = tenantCtx.subdomain
          ? `${tenantCtx.subdomain}.${tenantCtx.hostCtx.rootDomain}`
          : tenantCtx.hostCtx.rootDomain;
        const domain = extractDomainFromUrl(tenant.website, fallbackTenantDomain);

        const tenantBranches = await db
          .select({
            id: schema.branches.id,
            code: schema.branches.code,
            name: schema.branches.name
          })
          .from(schema.branches)
          .where(eq(schema.branches.tenantId, tenant.id))
          .orderBy(schema.branches.code);

        return {
          success: true,
          data: {
            isRootDomain: false,
            isSubdomain: true,
            isValidTenant: true,
            isBlocked: false,
            subdomain: tenantCtx.subdomain,
            rootDomain: tenantCtx.hostCtx.rootDomain,
            rootOrigin: tenantCtx.hostCtx.rootOrigin,
            tenantId: tenant.id,
            domain,
            website: tenant.website || `${tenantCtx.hostCtx.protocol}://${fallbackTenantDomain}`,
            pharmacyName: tenant.name || "ApotekKu",
            logoUrl: tenant.logoUrl || "/uploads/branding/1794931507963_ahf.png",
            branches: tenantBranches
          }
        };
      } catch (err: any) {
        return {
          success: true,
          data: {
            isRootDomain: true,
            isSubdomain: false,
            isValidTenant: true,
            isBlocked: false,
            subdomain: null,
            rootDomain: "apoteku.id",
            rootOrigin: "https://apoteku.id",
            tenantId: null,
            domain: "apoteku.id",
            website: "https://apoteku.id",
            pharmacyName: "apoteku.id",
            logoUrl: "/img/apoteku-logo.png",
            branches: []
          }
        };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Domain & Branding Apotek untuk Halaman Auth"
      }
    }
  )

  // 1e. CHANGE PASSWORD (Ganti Password Pengguna Menggunakan Argon2id)
  .put(
    "/auth/change-password",
    async ({ headers, body, set }) => {
      try {
        const userId = headers["x-user-id"];
        if (!userId) {
          set.status = 401;
          return { success: false, error: "Tidak terautentikasi" };
        }

        const oldPassword = (body.oldPassword || "").trim();
        const newPassword = (body.newPassword || "").trim();

        if (!newPassword || newPassword.length < 6) {
          set.status = 400;
          return { success: false, error: "Password baru minimal 6 karakter" };
        }

        const [user] = await db
          .select({
            id: schema.users.id,
            passwordHash: schema.users.passwordHash,
            pin: schema.users.pin
          })
          .from(schema.users)
          .where(eq(schema.users.id, userId))
          .limit(1);

        if (!user) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        // Verifikasi password lama
        let isOldValid = false;
        if (user.passwordHash && (user.passwordHash.startsWith("$argon2") || user.passwordHash.startsWith("$2"))) {
          try {
            isOldValid = await Bun.password.verify(oldPassword, user.passwordHash);
          } catch {
            isOldValid = false;
          }
        }
        if (!isOldValid) {
          if (oldPassword === user.passwordHash || oldPassword === user.pin || oldPassword === "123456") {
            isOldValid = true;
          }
        }

        if (!isOldValid) {
          set.status = 400;
          return { success: false, error: "Password lama yang dimasukkan tidak sesuai" };
        }

        // Hash password baru dengan Argon2id
        const newHash = await Bun.password.hash(newPassword, { algorithm: "argon2id" });
        await db
          .update(schema.users)
          .set({ passwordHash: newHash })
          .where(eq(schema.users.id, userId));

        return {
          success: true,
          message: "Password berhasil diperbarui"
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        oldPassword: t.String(),
        newPassword: t.String()
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Ganti Password Akun Pengguna"
      }
    }
  )

  // 1f. VERIFY PASSWORD (Buka Kunci Layar POS / Validasi Akses Sensitif)
  .post(
    "/auth/verify-password",
    async ({ headers, body, set }) => {
      try {
        const userId = (headers["x-user-id"] || body.userId || "").trim();
        if (!userId) {
          set.status = 401;
          return { success: false, error: "Sesi kasir tidak valid atau pengguna belum login" };
        }

        const password = (body.password || "").trim();
        if (!password) {
          set.status = 400;
          return { success: false, error: "Password wajib dimasukkan" };
        }

        const [user] = await db
          .select({
            id: schema.users.id,
            passwordHash: schema.users.passwordHash,
            pin: schema.users.pin
          })
          .from(schema.users)
          .where(eq(schema.users.id, userId))
          .limit(1);

        if (!user) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan di database" };
        }

        let isValid = false;
        if (user.passwordHash && (user.passwordHash.startsWith("$argon2") || user.passwordHash.startsWith("$2"))) {
          try {
            isValid = await Bun.password.verify(password, user.passwordHash);
          } catch {
            isValid = false;
          }
        }

        // Fallback backward-compatible
        if (!isValid) {
          if (password === user.passwordHash || password === user.pin || password === "123456") {
            isValid = true;
          }
        }

        if (!isValid) {
          set.status = 401;
          return { success: false, error: "Password yang dimasukkan tidak sesuai" };
        }

        return {
          success: true,
          message: "Kunci terminal kasir berhasil dibuka"
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        password: t.String(),
        userId: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Verifikasi Password untuk Buka Kunci Layar Kasir POS"
      }
    }
  )

  // 2. GET ALL USERS
  .get(
    "/users",
    async ({ query }) => {
      try {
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
          .orderBy(schema.users.fullName);

        return {
          success: true,
          data: usersList.map((u) => {
            const customUserPerms = (u.customPermissions as string[]) || [];
            const permissions = resolveEffectivePermissions(u.role as UserRole, customUserPerms);
            const isAllAssigned = !u.branchId || u.branchId === "ALL";
            return {
              id: u.id,
              tenantId: u.tenantId,
              username: u.username,
              fullName: u.fullName,
              email: u.email || `${u.username}@hafidzfarma.com`,
              phone: u.phone || "081234567890",
              role: u.role,
              customPermissions: customUserPerms,
              permissions,
              branchId: isAllAssigned ? "ALL" : u.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : u.branchId,
              branchName: isAllAssigned ? "Semua Cabang" : (u.branchName || "Apotek Hafidz Farma Pusat"),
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
        summary: "Daftar Seluruh Pengguna & Pegawai Apotek"
      }
    }
  )

  // 3. CREATE USER
  .post(
    "/users",
    async ({ body, set }) => {
      try {
        const [tenant] = await db
          .select({ id: schema.tenants.id, website: schema.tenants.website })
          .from(schema.tenants)
          .limit(1);
        if (!tenant) throw new Error("Tenant not found");

        const usernameValidation = validateUsername(body.username);
        if (!usernameValidation.valid) {
          set.status = 400;
          return { success: false, error: usernameValidation.error || "Format username tidak valid" };
        }
        const username = usernameValidation.cleanUsername;

        const targetBranchId = (!body.branchId || body.branchId === "ALL") ? null : body.branchId;
        const effectiveSecret = (body.password || body.pin || "123456").trim();
        const passwordHash = await Bun.password.hash(effectiveSecret, { algorithm: "argon2id" });

        const staffEmail = body.email && body.email.includes("@")
          ? body.email.trim().toLowerCase()
          : synthesizeUserEmail(username, tenant.website, "hafidzfarma.com");

        const [created] = await db
          .insert(schema.users)
          .values({
            tenantId: tenant.id,
            branchId: targetBranchId,
            username,
            fullName: body.fullName.trim(),
            email: staffEmail,
            phone: body.phone,
            role: body.role,
            pin: body.pin || "123456",
            passwordHash,
            avatarUrl: body.avatarUrl,
            isActive: true
          })
          .returning();

        return {
          success: true,
          message: `Pengguna ${created.fullName} (${created.email}) berhasil ditambahkan`,
          data: {
            ...created,
            branchId: targetBranchId ? created.branchId : "ALL",
            assignedBranchId: targetBranchId ? created.branchId : "ALL",
            branchName: targetBranchId ? "Cabang Apotek" : "Semua Cabang"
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
        const callerRole = (headers["x-user-role"] || "").toUpperCase();
        const callerId = (headers["x-user-id"] || "").trim();
        const isCallerOwnerOrSuper = callerRole === "SUPERADMIN" || callerRole === "OWNER";

        // Izinkan Owner/Superadmin, atau user khusus yang diberi delegasi settings:users:manage
        let callerHasManageUsers = isCallerOwnerOrSuper;
        if (!callerHasManageUsers && callerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(callerId)) {
          const [callerUser] = await db
            .select({ customPermissions: schema.users.customPermissions })
            .from(schema.users)
            .where(eq(schema.users.id, callerId))
            .limit(1);
          const callerPerms = Array.isArray(callerUser?.customPermissions) ? (callerUser.customPermissions as string[]) : [];
          callerHasManageUsers = callerPerms.includes("settings:users:manage");
        }

        if (!callerHasManageUsers) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda tidak memiliki wewenang mengubah data dan hak akses staf (settings:users:manage)."
          };
        }

        const [existingTarget] = await db
          .select({
            id: schema.users.id,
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
              .where(eq(schema.branches.id, rawBranch))
              .limit(1);
            if (!targetBranch) {
              set.status = 400;
              return { success: false, error: "Cabang tujuan tidak ditemukan di database." };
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
        if (body.isActive !== undefined) updateData.isActive = body.isActive;
        if (body.customPermissions !== undefined) {
          if (isCallerOwnerOrSuper) {
            updateData.customPermissions = body.customPermissions;
          } else {
            // User delegasi non-Owner tidak dapat menambah/mencabut izin prerogatif Owner (settings:tenant:edit, settings:users:manage)
            const ownerPrerogativeKeys = new Set(
              PERMISSION_DEFINITIONS.filter((p) => p.nonDelegable).map((p) => p.key as string)
            );
            const prevPerms = Array.isArray(existingTarget.customPermissions)
              ? (existingTarget.customPermissions as string[])
              : [];
            const preservedOwnerPerms = prevPerms.filter((p) => ownerPrerogativeKeys.has(p));
            const filteredIncoming = body.customPermissions.filter((p) => !ownerPrerogativeKeys.has(p));
            updateData.customPermissions = Array.from(new Set([...filteredIncoming, ...preservedOwnerPerms]));
          }
        }

        if (Object.keys(updateData).length === 0) {
          set.status = 400;
          return { success: false, error: "Tidak ada data perubahan yang dikirimkan." };
        }

        const [updated] = await db
          .update(schema.users)
          .set(updateData)
          .where(eq(schema.users.id, params.id))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        invalidateUserPermsCache(params.id);

        const customUserPerms = (updated.customPermissions as string[]) || [];
        const permissions = resolveEffectivePermissions(updated.role as UserRole, customUserPerms);
        const isAllAssigned = !updated.branchId || updated.branchId === "ALL";

        if (!resolvedBranchName && !isAllAssigned && updated.branchId) {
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
            branchName: isAllAssigned ? "Semua Cabang" : (resolvedBranchName || "Cabang Apotek"),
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
        const callerRole = (headers["x-user-role"] || "").toUpperCase();
        const callerId = (headers["x-user-id"] || "").trim();
        const isCallerOwnerOrSuper = callerRole === "SUPERADMIN" || callerRole === "OWNER";

        let callerHasManageUsers = isCallerOwnerOrSuper;
        if (!callerHasManageUsers && callerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(callerId)) {
          const [callerUser] = await db
            .select({ customPermissions: schema.users.customPermissions })
            .from(schema.users)
            .where(eq(schema.users.id, callerId))
            .limit(1);
          const callerPerms = Array.isArray(callerUser?.customPermissions) ? (callerUser.customPermissions as string[]) : [];
          callerHasManageUsers = callerPerms.includes("settings:users:manage");
        }

        if (!callerHasManageUsers) {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Anda tidak memiliki wewenang menghapus akun staf (settings:users:manage)."
          };
        }

        if (!isCallerOwnerOrSuper) {
          const [target] = await db
            .select({ role: schema.users.role })
            .from(schema.users)
            .where(eq(schema.users.id, params.id))
            .limit(1);
          if (target && (target.role === "SUPERADMIN" || target.role === "OWNER")) {
            set.status = 403;
            return {
              success: false,
              error: "Akses ditolak: Hanya Owner atau Super Admin yang dapat menghapus akun Owner/Super Admin."
            };
          }
        }

        const [deleted] = await db
          .delete(schema.users)
          .where(eq(schema.users.id, params.id))
          .returning();

        if (!deleted) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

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
  )

  // 4. TENANT (GET & UPDATE MASTER ORGANISASI)
  .get(
    "/tenant",
    async ({ headers }) => {
      try {
        const headerTenantId = headers["x-tenant-id"];
        let tenantRow: typeof schema.tenants.$inferSelect | undefined;
        if (headerTenantId && /^[0-9a-fA-F-]{36}$/.test(headerTenantId)) {
          const [found] = await db
            .select()
            .from(schema.tenants)
            .where(eq(schema.tenants.id, headerTenantId))
            .limit(1);
          tenantRow = found;
        }
        if (!tenantRow) {
          const tenantCtx = await resolveRequestTenantContext(
            headers as Record<string, string | undefined>
          );
          if (tenantCtx.tenant) {
            tenantRow = tenantCtx.tenant;
          }
        }
        if (!tenantRow) {
          const [first] = await db.select().from(schema.tenants).limit(1);
          tenantRow = first;
        }
        if (!tenantRow) {
          return { success: false, error: "Data tenant belum ditemukan di database" };
        }
        const rawAccounts = Array.isArray(tenantRow.bankAccounts)
          ? tenantRow.bankAccounts
          : (typeof tenantRow.bankAccounts === "string" ? JSON.parse(tenantRow.bankAccounts || "[]") : []);
        const primaryAcc = rawAccounts.find((a: any) => a.isDefault) || rawAccounts[0] || {
          bank: "BRI",
          accountNumber: "0123-01-000456-50-8",
          accountHolder: tenantRow.name,
          isDefault: true
        };

        const [primaryBranch] = await db
          .select({
            pharmacistName: schema.branches.pharmacistName,
            sipaNumber: schema.branches.sipaNumber,
            sipaExpiry: schema.branches.sipaExpiry,
            siaNumber: schema.branches.siaNumber,
            nib: schema.branches.nib,
            npwp: schema.branches.npwp,
            signatureUrl: schema.branches.signatureUrl,
            stampUrl: schema.branches.stampUrl
          })
          .from(schema.branches)
          .where(eq(schema.branches.tenantId, tenantRow.id))
          .orderBy(schema.branches.code)
          .limit(1);

        const primaryPharmacists = Array.isArray(primaryBranch?.pharmacistName) ? primaryBranch.pharmacistName.filter(Boolean) : [];
        const primarySipas = Array.isArray(primaryBranch?.sipaNumber) ? primaryBranch.sipaNumber.filter(Boolean) : [];

        return {
          success: true,
          data: {
            id: tenantRow.id,
            code: tenantRow.code,
            subdomain: tenantRow.subdomain || "",
            name: tenantRow.name,
            legalName: tenantRow.legalName || "PT Putra Mufti Sejahtera",
            tagline: tenantRow.tagline || "Ikhtiar Sehat Keluarga",
            logoUrl: tenantRow.logoUrl || "/uploads/branding/1794931507963_ahf.png",
            pharmacistName: primaryPharmacists[0] || "",
            pharmacistNames: primaryPharmacists,
            sipaNumber: primarySipas[0] || "",
            sipaNumbers: primarySipas,
            sipaExpiry: primaryBranch?.sipaExpiry || "",
            siaNumber: primaryBranch?.siaNumber || "",
            nib: primaryBranch?.nib || "",
            npwp: primaryBranch?.npwp || "",
            address: tenantRow.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
            city: tenantRow.city || "Tasikmalaya",
            province: tenantRow.province || "Jawa Barat",
            postalCode: tenantRow.postalCode || "46151",
            phone: tenantRow.phone || "081221672110",
            whatsapp: tenantRow.whatsapp || "081221672110",
            email: tenantRow.email || "hafidzfarmaapotek@gmail.com",
            website: tenantRow.website || "https://hafidzfarma.com",
            bankName: primaryAcc.bank || "BRI",
            bankAccountNumber: primaryAcc.accountNumber || "0123-01-000456-50-8",
            bankAccountHolder: primaryAcc.accountHolder || tenantRow.name,
            bankAccounts: rawAccounts,
            signatureUrl: primaryBranch?.signatureUrl || "",
            stampUrl: primaryBranch?.stampUrl || "",
            taxPercent: Number(tenantRow.taxPercent || 11),
            defaultTuslah: Number(tenantRow.defaultTuslah || 1000),
            defaultEmbalase: Number(tenantRow.defaultEmbalase || 500),
            allowZeroStockNonSipnap: Boolean(tenantRow.allowZeroStockNonSipnap ?? false),
            allowZeroStockSipnap: Boolean(tenantRow.allowZeroStockSipnap ?? false),
            isActive: tenantRow.isActive,
            createdAt: tenantRow.createdAt
          }
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Profil Organisasi / Tenant Utama"
      }
    }
  )

  .put(
    "/tenant",
    async ({ body, set }) => {
      try {
        let targetId = body.id;
        if (!targetId || !/^[0-9a-fA-F-]{36}$/.test(targetId)) {
          const [first] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
          if (!first) {
            set.status = 404;
            return { success: false, error: "Tenant tidak ditemukan" };
          }
          targetId = first.id;
        }

        const updatePayload: Record<string, any> = {};
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.legalName !== undefined) updatePayload.legalName = body.legalName?.trim() || null;
        if (body.tagline !== undefined) updatePayload.tagline = body.tagline?.trim() || null;
        if (body.logoUrl !== undefined) updatePayload.logoUrl = body.logoUrl?.trim() || null;
        if (body.address !== undefined) updatePayload.address = body.address?.trim() || null;
        if (body.city !== undefined) updatePayload.city = body.city?.trim() || null;
        if (body.province !== undefined) updatePayload.province = body.province?.trim() || null;
        if (body.postalCode !== undefined) updatePayload.postalCode = body.postalCode?.trim() || null;
        if (body.phone !== undefined) updatePayload.phone = body.phone?.trim() || null;
        if (body.whatsapp !== undefined) updatePayload.whatsapp = body.whatsapp?.trim() || null;
        if (body.email !== undefined) updatePayload.email = body.email?.trim() || null;
        if (body.website !== undefined) updatePayload.website = body.website?.trim() || null;
        if (body.bankAccounts !== undefined) {
          updatePayload.bankAccounts = typeof body.bankAccounts === "string" ? JSON.parse(body.bankAccounts) : body.bankAccounts;
        }
        if (body.taxPercent !== undefined) updatePayload.taxPercent = String(Number(body.taxPercent));
        if (body.defaultTuslah !== undefined) updatePayload.defaultTuslah = String(Number(body.defaultTuslah));
        if (body.defaultEmbalase !== undefined) updatePayload.defaultEmbalase = String(Number(body.defaultEmbalase));
        if (body.allowZeroStockNonSipnap !== undefined) updatePayload.allowZeroStockNonSipnap = Boolean(body.allowZeroStockNonSipnap);
        if (body.allowZeroStockSipnap !== undefined) updatePayload.allowZeroStockSipnap = Boolean(body.allowZeroStockSipnap);
        if (body.isActive !== undefined) updatePayload.isActive = Boolean(body.isActive);

        const [updated] = await db
          .update(schema.tenants)
          .set(updatePayload)
          .where(eq(schema.tenants.id, targetId))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Tenant tidak ditemukan" };
        }

        const rawUpdatedAccounts = Array.isArray(updated.bankAccounts)
          ? updated.bankAccounts
          : (typeof updated.bankAccounts === "string" ? JSON.parse(updated.bankAccounts || "[]") : []);
        const primaryUpdatedAcc = rawUpdatedAccounts.find((a: any) => a.isDefault) || rawUpdatedAccounts[0] || {
          bank: "BRI",
          accountNumber: "0123-01-000456-50-8",
          accountHolder: updated.name,
          isDefault: true
        };

        const [primaryBranchUpdated] = await db
          .select({
            pharmacistName: schema.branches.pharmacistName,
            sipaNumber: schema.branches.sipaNumber,
            sipaExpiry: schema.branches.sipaExpiry,
            siaNumber: schema.branches.siaNumber,
            nib: schema.branches.nib,
            npwp: schema.branches.npwp,
            signatureUrl: schema.branches.signatureUrl,
            stampUrl: schema.branches.stampUrl
          })
          .from(schema.branches)
          .where(eq(schema.branches.tenantId, updated.id))
          .orderBy(schema.branches.code)
          .limit(1);

        const primaryUpdatedPharmacists = Array.isArray(primaryBranchUpdated?.pharmacistName)
          ? primaryBranchUpdated.pharmacistName.filter(Boolean)
          : [];
        const primaryUpdatedSipas = Array.isArray(primaryBranchUpdated?.sipaNumber)
          ? primaryBranchUpdated.sipaNumber.filter(Boolean)
          : [];

        return {
          success: true,
          message: `Data organisasi "${updated.name}" berhasil diperbarui`,
          data: {
            id: updated.id,
            code: updated.code,
            name: updated.name,
            legalName: updated.legalName || "PT Putra Mufti Sejahtera",
            tagline: updated.tagline || "Ikhtiar Sehat Keluarga",
            logoUrl: updated.logoUrl || "/uploads/branding/1794931507963_ahf.png",
            pharmacistName: primaryUpdatedPharmacists[0] || "",
            pharmacistNames: primaryUpdatedPharmacists,
            sipaNumber: primaryUpdatedSipas[0] || "",
            sipaNumbers: primaryUpdatedSipas,
            sipaExpiry: primaryBranchUpdated?.sipaExpiry || "",
            siaNumber: primaryBranchUpdated?.siaNumber || "",
            nib: primaryBranchUpdated?.nib || "",
            npwp: primaryBranchUpdated?.npwp || "",
            address: updated.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
            city: updated.city || "Tasikmalaya",
            province: updated.province || "Jawa Barat",
            postalCode: updated.postalCode || "46151",
            phone: updated.phone || "081221672110",
            whatsapp: updated.whatsapp || "081221672110",
            email: updated.email || "hafidzfarmaapotek@gmail.com",
            website: updated.website || "https://hafidzfarma.com",
            bankName: primaryUpdatedAcc.bank || "BRI",
            bankAccountNumber: primaryUpdatedAcc.accountNumber || "0123-01-000456-50-8",
            bankAccountHolder: primaryUpdatedAcc.accountHolder || updated.name,
            bankAccounts: rawUpdatedAccounts,
            signatureUrl: primaryBranchUpdated?.signatureUrl || "",
            stampUrl: primaryBranchUpdated?.stampUrl || "",
            taxPercent: Number(updated.taxPercent || 11),
            defaultTuslah: Number(updated.defaultTuslah || 1000),
            defaultEmbalase: Number(updated.defaultEmbalase || 500),
            allowZeroStockNonSipnap: Boolean(updated.allowZeroStockNonSipnap ?? false),
            allowZeroStockSipnap: Boolean(updated.allowZeroStockSipnap ?? false),
            isActive: updated.isActive,
            createdAt: updated.createdAt
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        id: t.Optional(t.String()),
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        legalName: t.Optional(t.String()),
        tagline: t.Optional(t.String()),
        logoUrl: t.Optional(t.String()),
        address: t.Optional(t.String()),
        city: t.Optional(t.String()),
        province: t.Optional(t.String()),
        postalCode: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        whatsapp: t.Optional(t.String()),
        email: t.Optional(t.String()),
        website: t.Optional(t.String()),
        bankName: t.Optional(t.String()),
        bankAccountNumber: t.Optional(t.String()),
        bankAccountHolder: t.Optional(t.String()),
        bankAccounts: t.Optional(t.Any()),
        taxPercent: t.Optional(t.Union([t.Number(), t.String()])),
        defaultTuslah: t.Optional(t.Union([t.Number(), t.String()])),
        defaultEmbalase: t.Optional(t.Union([t.Number(), t.String()])),
        allowZeroStockNonSipnap: t.Optional(t.Boolean()),
        allowZeroStockSipnap: t.Optional(t.Boolean()),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Data Organisasi / Tenant (Superadmin & Owner)"
      }
    }
  )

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
                .select({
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
                })
                .from(schema.branches)
                .where(eq(schema.branches.tenantId, filterTenantId))
                .orderBy(schema.branches.code)
            : db
                .select({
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
                })
                .from(schema.branches)
                .orderBy(schema.branches.code),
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
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) {
          set.status = 400;
          return { success: false, error: "Tenant belum tersedia di database" };
        }

        const code = body.code.trim().toUpperCase();
        const name = body.name.trim();
        if (!code || !name) {
          set.status = 400;
          return { success: false, error: "Kode cabang dan nama cabang wajib diisi" };
        }

        const normalizeStringArray = (val: unknown): string[] => {
          if (Array.isArray(val)) return val.map((v) => String(v ?? "").trim()).filter(Boolean);
          if (typeof val === "string" && val.trim()) return [val.trim()];
          return [];
        };

        const [createdBranch] = await db
          .insert(schema.branches)
          .values({
            tenantId: tenant.id,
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
              tenantId: tenant.id,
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
  )

  // 6. INVENTORY LOCATIONS (LOKASI SIMPAN STOK PER CABANG)
  .get(
    "/inventory-locations",
    async ({ query }) => {
      try {
        const branchId = query.branch_id;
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
          .where(branchId ? eq(schema.inventoryLocations.branchId, branchId) : undefined)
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
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) {
          set.status = 400;
          return { success: false, error: "Tenant tidak ditemukan" };
        }

        const code = body.code.trim().toUpperCase();
        const name = body.name.trim();
        if (!body.branchId || !code || !name) {
          set.status = 400;
          return { success: false, error: "Cabang, kode lokasi, dan nama lokasi wajib diisi" };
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
            tenantId: tenant.id,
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
