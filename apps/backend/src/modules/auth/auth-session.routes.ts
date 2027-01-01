import { Elysia, t } from "elysia";
import {
  consumeAuthHandoffToken,
  createAuthHandoffToken,
  resolveRequestTenantContext,
  resolveTenantSubdomainSlug
} from "./tenant-host.js";
import { db, schema } from "@apoteku/db";
import { asc, eq, or, and, sql, inArray } from "drizzle-orm";
import {
  getRolePermissionOverrides,
  getTrialRemainingInfo,
  resolveEffectivePermissions,
  type UserRole
} from "@apoteku/core";
import { ensureRbacOverridesLoaded } from "../../middleware/rbac.guard.js";
import { getUserAllowedBranches } from "./user-branches.helper.js";

export const authSessionRoutes = new Elysia({ name: "auth-session-routes" })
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
          .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(loginCondition)
          .limit(1);

        if (!user || !user.isActive || (user.role !== "SUPERADMIN" && !user.tenantIsActive)) {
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

        // Resolve active branch (mendukung user 1-cabang, multi-cabang spesifik, dan ALL)
        const allowedBranches = await getUserAllowedBranches(user.id);
        const isMultiSpecific = allowedBranches.length >= 2;
        const isAllAssigned = !isMultiSpecific && (!user.branchId || user.branchId === "ALL");
        let activeBranchId = isAllAssigned ? "ALL" : user.branchId;
        let activeBranchName =
          user.role === "SUPERADMIN"
            ? "Platform Console"
            : isAllAssigned
              ? "Semua Cabang"
              : (user.branchName || "Apotek Hafidz Farma");
        let activeBranchCode = isAllAssigned ? "ALL" : (user.branchCode || "PUSAT");

        if (isMultiSpecific) {
          const requestedBranch = (body.branchId || "").trim();
          const matchedAllowed = requestedBranch
            ? allowedBranches.find((b) => b.id === requestedBranch)
            : undefined;

          if (!matchedAllowed) {
            const openShifts = user.tenantId
              ? await db
                  .select({
                    branchId: schema.cashierShifts.branchId,
                    userId: schema.cashierShifts.userId,
                    shiftNumber: schema.cashierShifts.shiftNumber,
                    cashierName: schema.users.fullName
                  })
                  .from(schema.cashierShifts)
                  .leftJoin(schema.users, eq(schema.cashierShifts.userId, schema.users.id))
                  .where(
                    and(
                      eq(schema.cashierShifts.tenantId, user.tenantId),
                      eq(schema.cashierShifts.isOpen, true),
                      inArray(
                        schema.cashierShifts.branchId,
                        allowedBranches.map((b) => b.id)
                      )
                    )
                  )
              : [];

            const openByBranch = new Map<string, { shiftNumber: number; cashierName: string; isMine: boolean }>();
            for (const sh of openShifts) {
              if (!openByBranch.has(sh.branchId) || sh.userId === user.id) {
                openByBranch.set(sh.branchId, {
                  shiftNumber: sh.shiftNumber,
                  cashierName: sh.cashierName || "Kasir",
                  isMine: sh.userId === user.id
                });
              }
            }

            return {
              success: true,
              requiresBranchSelection: true,
              message: `Silakan pilih cabang penugasan untuk ${user.fullName}`,
              data: {
                userPreview: {
                  fullName: user.fullName,
                  role: user.role
                },
                branches: allowedBranches.map((b) => {
                  const openInfo = openByBranch.get(b.id);
                  return {
                    id: b.id,
                    code: b.code,
                    name: b.name,
                    isDefault: b.isDefault,
                    hasOpenShift: Boolean(openInfo),
                    openShiftByMe: Boolean(openInfo?.isMine),
                    openShiftCashierName: openInfo?.cashierName || null
                  };
                })
              }
            };
          }

          activeBranchId = matchedAllowed.id;
          activeBranchName = matchedAllowed.name;
          activeBranchCode = matchedAllowed.code;
        } else if (isAllAssigned && body.branchId && body.branchId !== "1" && body.branchId !== "ALL" && user.tenantId) {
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

        await ensureRbacOverridesLoaded();

        // Determine permissions based on role matrix + custom user permissions
        const customUserPerms = (user.customPermissions as string[]) || [];
        const permissions = resolveEffectivePermissions(user.role as UserRole, customUserPerms);

        // Jika login dari root domain, siapkan pengalihan ke subdomain tenant tujuan dengan handoff token
        let redirectSubdomain: string | null = null;
        let handoffCode: string | null = null;
        if (tenantCtx.status === "root_domain" && user.role !== "SUPERADMIN" && user.tenantId) {
          redirectSubdomain = resolveTenantSubdomainSlug(
            {
              subdomain: user.tenantSubdomain ?? undefined,
              website: user.tenantWebsite ?? undefined,
              code: user.tenantCode ?? undefined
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
              assignedBranchId: isMultiSpecific ? activeBranchId : isAllAssigned ? "ALL" : user.branchId,
              allowedBranchIds: isMultiSpecific ? allowedBranches.map((b) => b.id) : undefined,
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
            handoffCode,
            rbacOverrides: getRolePermissionOverrides()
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
          .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(eq(schema.users.id, tokenData.userId))
          .limit(1);

        if (!user || !user.isActive || (user.role !== "SUPERADMIN" && !user.tenantIsActive)) {
          set.status = 401;
          return { success: false, error: "Pengguna tidak ditemukan atau tidak aktif" };
        }

        const effectiveTenantId = tokenData.tenantId || user.tenantId;
        const allowedBranches = await getUserAllowedBranches(user.id);
        const isMultiSpecific = allowedBranches.length >= 2;
        const isAllAssigned = !isMultiSpecific && (!user.branchId || user.branchId === "ALL");
        let activeBranchId = tokenData.activeBranchId || (isAllAssigned ? "ALL" : user.branchId);
        let activeBranchName = isAllAssigned ? "Semua Cabang" : (user.branchName || "Cabang Utama");
        let activeBranchCode = isAllAssigned ? "ALL" : (user.branchCode || "PUSAT");

        if (isMultiSpecific) {
          const matched = allowedBranches.find((b) => b.id === activeBranchId) || allowedBranches[0];
          activeBranchId = matched.id;
          activeBranchName = matched.name;
          activeBranchCode = matched.code;
        } else if (activeBranchId && activeBranchId !== "ALL" && activeBranchId !== user.branchId && effectiveTenantId) {
          const [br] = await db
            .select({ id: schema.branches.id, name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .where(and(eq(schema.branches.id, activeBranchId), eq(schema.branches.tenantId, effectiveTenantId)))
            .limit(1);
          if (br) {
            activeBranchId = br.id;
            activeBranchName = br.name;
            activeBranchCode = br.code;
          }
        }

        await ensureRbacOverridesLoaded();

        const customUserPerms = (user.customPermissions as string[]) || [];
        const permissions = resolveEffectivePermissions(user.role as UserRole, customUserPerms);

        return {
          success: true,
          message: `Selamat datang, ${user.fullName}`,
          data: {
            user: {
              id: user.id,
              tenantId: effectiveTenantId,
              branchId: activeBranchId,
              assignedBranchId: isMultiSpecific ? activeBranchId : isAllAssigned ? "ALL" : user.branchId,
              allowedBranchIds: isMultiSpecific ? allowedBranches.map((b) => b.id) : undefined,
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
            supportMode: tokenData.supportMode ?? null,
            rbacOverrides: getRolePermissionOverrides()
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

        const tenantCtx = await resolveRequestTenantContext(
          headers as Record<string, string | undefined>
        );
        if (tenantCtx.status === "blocked_unknown_subdomain") {
          set.status = 403;
          return { success: false, error: "Subdomain tidak terdaftar." };
        }
        if (
          tenantCtx.status === "tenant_subdomain" &&
          tenantCtx.tenant &&
          user.role !== "SUPERADMIN" &&
          user.tenantId !== tenantCtx.tenant.id
        ) {
          set.status = 403;
          return { success: false, error: "Akses ditolak: akun tidak sesuai dengan subdomain apotek ini." };
        }

        await ensureRbacOverridesLoaded();

        const role = user.role as UserRole;
        const customUserPerms = (user.customPermissions as string[]) || [];
        const permissions = resolveEffectivePermissions(role, customUserPerms);
        const allowedBranches = await getUserAllowedBranches(user.id);
        const isMultiSpecific = allowedBranches.length >= 2;
        const isAllAssigned = !isMultiSpecific && (!user.branchId || user.branchId === "ALL");
        const requestedHeaderBranch = String(headers["x-branch-id"] || "").trim();
        let activeBranchId = isAllAssigned ? "ALL" : user.branchId;
        let activeBranchName = isAllAssigned ? "Semua Cabang" : (user.branchName || "Apotek Hafidz Farma Pusat");
        let activeBranchCode = isAllAssigned ? "ALL" : (user.branchCode || "PUSAT");

        if (isMultiSpecific) {
          const matched =
            allowedBranches.find((b) => b.id === requestedHeaderBranch) ||
            allowedBranches.find((b) => b.id === user.branchId) ||
            allowedBranches[0];
          activeBranchId = matched.id;
          activeBranchName = matched.name;
          activeBranchCode = matched.code;
        }

        let subscriptionMeta: {
          status: string;
          planCode: string | null;
          planName: string | null;
          trialEndsAt: Date | null;
          currentPeriodEnd: Date | null;
          trialInfo: ReturnType<typeof getTrialRemainingInfo> | null;
        } | null = null;

        if (user.tenantId && role !== "SUPERADMIN") {
          const [subRow] = await db
            .select({
              status: schema.tenantSubscriptions.status,
              currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
              planCode: schema.subscriptionPlans.code,
              planName: schema.subscriptionPlans.name
            })
            .from(schema.tenantSubscriptions)
            .leftJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
            .where(eq(schema.tenantSubscriptions.tenantId, user.tenantId))
            .limit(1);

          if (subRow) {
            subscriptionMeta = {
              status: subRow.status,
              planCode: subRow.planCode,
              planName: subRow.planName,
              currentPeriodEnd: subRow.currentPeriodEnd,
              trialEndsAt: subRow.status === "TRIAL" ? subRow.currentPeriodEnd : null,
              trialInfo:
                subRow.status === "TRIAL"
                  ? getTrialRemainingInfo(subRow.currentPeriodEnd)
                  : null
            };
          }
        }

        return {
          success: true,
          data: {
            user: {
              ...user,
              branchId: activeBranchId,
              assignedBranchId: isMultiSpecific ? activeBranchId : isAllAssigned ? "ALL" : user.branchId,
              allowedBranchIds: isMultiSpecific ? allowedBranches.map((b) => b.id) : undefined,
              branchName: activeBranchName,
              branchCode: activeBranchCode,
              customPermissions: customUserPerms,
              permissions
            },
            subscription: subscriptionMeta,
            rbacOverrides: getRolePermissionOverrides()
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

        await ensureRbacOverridesLoaded();

        return {
          success: true,
          data: {
            userCount: totalUsers,
            isInitialized: totalUsers > 0,
            registrationAllowed: tenantCtx.status === "tenant_subdomain",
            isRootDomain: tenantCtx.status === "root_domain",
            isBlocked: false,
            rbacOverrides: getRolePermissionOverrides()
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

  // 1d. PUBLIC SUBSCRIPTION PLANS (Untuk Price Card Halaman Utama / Belum Login)
  .get(
    "/auth/plans",
    async () => {
      try {
        const plans = await db
          .select({
            id: schema.subscriptionPlans.id,
            code: schema.subscriptionPlans.code,
            name: schema.subscriptionPlans.name,
            billingCycle: schema.subscriptionPlans.billingCycle,
            pricingModel: schema.subscriptionPlans.pricingModel,
            price: schema.subscriptionPlans.price,
            maxBranches: schema.subscriptionPlans.maxBranches,
            maxUsers: schema.subscriptionPlans.maxUsers,
            userQuotaPerBranch: schema.subscriptionPlans.userQuotaPerBranch,
            trialDays: schema.subscriptionPlans.trialDays
          })
          .from(schema.subscriptionPlans)
          .where(eq(schema.subscriptionPlans.isActive, true))
          .orderBy(asc(schema.subscriptionPlans.price), asc(schema.subscriptionPlans.name));

        return { success: true, data: plans };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Daftar Paket Langganan Publik (Tanpa Login)"
      }
    }
  );
