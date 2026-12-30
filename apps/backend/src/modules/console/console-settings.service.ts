import { db, queryClient, schema } from "@apoteku/db";
import {
  ALL_ROLES,
  ROLE_PERMISSIONS,
  getEffectiveRolePermissions,
  isExplicitGrantPermission,
  isValidRole,
  PERMISSION_KEYS,
  setRolePermissionOverrides,
  validateUsername,
  type PermissionKey,
  type UserRole
} from "@apoteku/core";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { UPLOADS_ROOT } from "../media/media.routes.js";
import {
  ensureRbacOverridesLoaded,
  invalidateRbacOverridesCache,
  invalidateUserPermsCache
} from "../../middleware/rbac.guard.js";
import type { ConsoleActor } from "./console-health.service.js";

function maskSecret(val?: string | null): string {
  const raw = (val || "").trim();
  if (!raw) return "-";
  if (raw.length <= 6) return "***";
  return `${raw.slice(0, 4)}••••${raw.slice(-3)}`;
}

export async function listConsoleRbacUsers(params: {
  scope?: "platform" | "all";
  search?: string;
  role?: string;
  tenantId?: string;
  page?: number;
  limit?: number;
}) {
  const scope = params.scope === "all" ? "all" : "platform";
  const page = Math.max(1, Number(params.page || 1));
  const limit = Math.min(100, Math.max(5, Number(params.limit || 20)));
  const offset = (page - 1) * limit;

  const conditions = [];
  if (scope === "platform") {
    conditions.push(eq(schema.users.role, "SUPERADMIN"));
  } else if (params.role && params.role !== "ALL") {
    conditions.push(eq(schema.users.role, params.role.toUpperCase()));
  }

  if (params.tenantId && params.tenantId !== "ALL") {
    conditions.push(eq(schema.users.tenantId, params.tenantId));
  }

  if (params.search?.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(schema.users.fullName, q),
        ilike(schema.users.username, q),
        ilike(schema.users.email, q)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(whereClause);

  const total = Number(countRow?.total || 0);

  const rows = await db
    .select({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      tenantName: schema.tenants.name,
      subdomain: schema.tenants.subdomain,
      branchId: schema.users.branchId,
      username: schema.users.username,
      fullName: schema.users.fullName,
      email: schema.users.email,
      phone: schema.users.phone,
      role: schema.users.role,
      customPermissions: schema.users.customPermissions,
      isActive: schema.users.isActive,
      createdAt: schema.users.createdAt
    })
    .from(schema.users)
    .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
    .where(whereClause)
    .orderBy(desc(schema.users.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    items: rows.map((r) => ({
      ...r,
      customPermissions: Array.isArray(r.customPermissions) ? r.customPermissions : []
    })),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit))
  };
}

export async function createPlatformSuperadmin(
  actor: ConsoleActor,
  body: { fullName: string; email: string; username: string; password: string; phone?: string }
) {
  const fullName = body.fullName.trim();
  if (fullName.length < 2) throw new Error("Nama lengkap minimal 2 karakter.");

  const email = body.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Format email tidak valid.");
  }

  const usernameCheck = validateUsername(body.username);
  if (!usernameCheck.valid) {
    throw new Error(usernameCheck.error || "Format username tidak valid.");
  }

  const password = body.password.trim();
  if (password.length < 6) {
    throw new Error("Password minimal 6 karakter.");
  }

  const [dupEmail] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(sql`LOWER(${schema.users.email}) = ${email}`)
    .limit(1);
  if (dupEmail) {
    throw new Error(`Email "${email}" sudah terdaftar pada sistem.`);
  }

  const [dupUsername] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(isNull(schema.users.tenantId), sql`LOWER(${schema.users.username}) = ${usernameCheck.cleanUsername}`))
    .limit(1);
  if (dupUsername) {
    throw new Error(`Username "${usernameCheck.cleanUsername}" sudah digunakan oleh Superadmin lain.`);
  }

  const passwordHash = await Bun.password.hash(password, { algorithm: "bcrypt", cost: 10 });

  const [created] = await db
    .insert(schema.users)
    .values({
      tenantId: null,
      branchId: null,
      username: usernameCheck.cleanUsername,
      fullName,
      email,
      phone: body.phone?.trim() || null,
      role: "SUPERADMIN",
      customPermissions: [],
      passwordHash,
      isActive: true
    })
    .returning({
      id: schema.users.id,
      username: schema.users.username,
      fullName: schema.users.fullName,
      email: schema.users.email,
      role: schema.users.role,
      isActive: schema.users.isActive,
      createdAt: schema.users.createdAt
    });

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "PLATFORM_ADMIN_CREATE",
    metadata: { targetUserId: created.id, email, username: created.username }
  });

  return created;
}

export async function updateConsoleUserAccess(
  actor: ConsoleActor,
  userId: string,
  body: {
    isActive?: boolean;
    role?: string;
    customPermissions?: string[];
    resetPassword?: string;
  }
) {
  const [target] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);

  if (!target) {
    throw new Error("Pengguna tidak ditemukan.");
  }

  if (actor.userId && actor.userId === userId) {
    if (body.isActive === false) {
      throw new Error("Anda tidak dapat menonaktifkan akun Superadmin Anda sendiri.");
    }
    if (body.role && body.role.toUpperCase() !== "SUPERADMIN") {
      throw new Error("Anda tidak dapat menurunkan role Superadmin Anda sendiri.");
    }
  }

  const updates: Record<string, unknown> = {};

  if (typeof body.isActive === "boolean") {
    updates.isActive = body.isActive;
  }

  if (body.role) {
    const nextRole = body.role.trim().toUpperCase();
    if (!isValidRole(nextRole)) {
      throw new Error(`Role "${body.role}" tidak valid.`);
    }
    if (nextRole !== "SUPERADMIN" && !target.tenantId) {
      throw new Error("Akun platform tanpa tenant hanya dapat memiliki role SUPERADMIN.");
    }
    updates.role = nextRole;
  }

  if (Array.isArray(body.customPermissions)) {
    const validSet = new Set<string>(PERMISSION_KEYS);
    updates.customPermissions = body.customPermissions.filter((p) => validSet.has(p));
  }

  if (body.resetPassword !== undefined) {
    const pw = body.resetPassword.trim();
    if (pw.length < 6) {
      throw new Error("Password baru minimal 6 karakter.");
    }
    updates.passwordHash = await Bun.password.hash(pw, { algorithm: "bcrypt", cost: 10 });
  }

  if (Object.keys(updates).length === 0) {
    return {
      id: target.id,
      username: target.username,
      fullName: target.fullName,
      email: target.email,
      role: target.role,
      customPermissions: target.customPermissions || [],
      isActive: target.isActive
    };
  }

  const [updated] = await db
    .update(schema.users)
    .set(updates)
    .where(eq(schema.users.id, userId))
    .returning({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      username: schema.users.username,
      fullName: schema.users.fullName,
      email: schema.users.email,
      role: schema.users.role,
      customPermissions: schema.users.customPermissions,
      isActive: schema.users.isActive
    });

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "USER_ACCESS_UPDATE",
    targetTenantId: target.tenantId,
    metadata: {
      targetUserId: userId,
      changedFields: Object.keys(updates).filter((k) => k !== "passwordHash"),
      passwordReset: Boolean(body.resetPassword)
    }
  });

  return updated;
}

export async function getPlatformConfig() {
  const [settings] = await db
    .select()
    .from(schema.platformSettings)
    .where(eq(schema.platformSettings.id, "global"))
    .limit(1);

  let dbConnected = false;
  try {
    await queryClient`SELECT 1`;
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  const midtransServerKey = process.env.MIDTRANS_SERVER_KEY || "";
  const midtransClientKey = process.env.MIDTRANS_CLIENT_KEY || "";
  const midtransMerchantId = process.env.MIDTRANS_MERCHANT_ID || "";
  const midtransIsProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";

  return {
    config: {
      platformName: settings?.platformName || "Apoteku.id",
      baseDomain: settings?.baseDomain || "apoteku.id",
      supportEmail: settings?.supportEmail || "support@apoteku.id",
      supportWhatsapp: settings?.supportWhatsapp || "",
      defaultTrialDays: Number(settings?.defaultTrialDays ?? 3),
      allowPublicRegistration: settings?.allowPublicRegistration ?? true,
      impersonationMaxMinutes: Number(settings?.impersonationMaxMinutes ?? 60),
      maintenanceMode: settings?.maintenanceMode ?? false,
      billingAutoGenerateDaysBefore: Number(settings?.billingAutoGenerateDaysBefore ?? 7),
      enabledPaymentChannelsCount: Array.isArray(settings?.enabledPaymentChannels)
        ? settings.enabledPaymentChannels.length
        : 0,
      updatedAt: settings?.updatedAt || null
    },
    environment: {
      nodeEnv: process.env.NODE_ENV || "development",
      dbConnected,
      uploadsRoot: UPLOADS_ROOT,
      midtransConfigured: Boolean(midtransServerKey && midtransClientKey),
      midtransIsProduction,
      midtransMerchantIdMasked: maskSecret(midtransMerchantId),
      midtransServerKeyMasked: maskSecret(midtransServerKey)
    }
  };
}

export async function updatePlatformConfig(
  actor: ConsoleActor,
  body: {
    platformName: string;
    baseDomain: string;
    supportEmail?: string;
    supportWhatsapp?: string;
    defaultTrialDays: number;
    allowPublicRegistration: boolean;
    impersonationMaxMinutes: number;
  }
) {
  const platformName = body.platformName.trim();
  if (platformName.length < 2) throw new Error("Nama platform minimal 2 karakter.");

  const baseDomain = body.baseDomain.trim().toLowerCase();
  if (!baseDomain || !baseDomain.includes(".")) {
    throw new Error("Base domain tidak valid (contoh: apoteku.id).");
  }

  const supportEmail = (body.supportEmail || "").trim();
  if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    throw new Error("Format email dukungan tidak valid.");
  }

  const defaultTrialDays = Math.min(90, Math.max(1, Math.round(Number(body.defaultTrialDays || 3))));
  const impersonationMaxMinutes = Math.min(
    480,
    Math.max(5, Math.round(Number(body.impersonationMaxMinutes || 60)))
  );

  await db
    .insert(schema.platformSettings)
    .values({
      id: "global",
      platformName,
      baseDomain,
      supportEmail: supportEmail || null,
      supportWhatsapp: (body.supportWhatsapp || "").trim(),
      defaultTrialDays,
      allowPublicRegistration: Boolean(body.allowPublicRegistration),
      impersonationMaxMinutes,
      updatedBy: actor.userId || null,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.id,
      set: {
        platformName,
        baseDomain,
        supportEmail: supportEmail || null,
        supportWhatsapp: (body.supportWhatsapp || "").trim(),
        defaultTrialDays,
        allowPublicRegistration: Boolean(body.allowPublicRegistration),
        impersonationMaxMinutes,
        updatedBy: actor.userId || null,
        updatedAt: new Date()
      }
    });

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "PLATFORM_CONFIG_UPDATE",
    metadata: {
      platformName,
      baseDomain,
      defaultTrialDays,
      allowPublicRegistration: Boolean(body.allowPublicRegistration),
      impersonationMaxMinutes
    }
  });

  return getPlatformConfig();
}

function sanitizeRolePermissionsList(role: UserRole, rawPerms: unknown): PermissionKey[] {
  if (!Array.isArray(rawPerms)) return [];
  const validSet = new Set<string>(PERMISSION_KEYS);
  const cleaned: PermissionKey[] = [];
  for (const item of rawPerms) {
    if (typeof item !== "string" || !validSet.has(item)) continue;
    const perm = item as PermissionKey;
    if (isExplicitGrantPermission(perm)) continue;
    if (role !== "SUPERADMIN" && perm === "console:platform:manage") continue;
    if (!cleaned.includes(perm)) cleaned.push(perm);
  }
  return cleaned;
}

function samePermissionSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
}

export async function getConsoleRbacMatrix() {
  await ensureRbacOverridesLoaded(true);

  const [row] = await db
    .select({ rbacRoleOverrides: schema.platformSettings.rbacRoleOverrides })
    .from(schema.platformSettings)
    .where(eq(schema.platformSettings.id, "global"))
    .limit(1);

  const rawOverrides = (row?.rbacRoleOverrides as Record<string, string[]> | null) || {};
  const defaults: Record<string, string[]> = {};
  const effective: Record<string, string[]> = {};

  for (const role of ALL_ROLES) {
    defaults[role] = [...(ROLE_PERMISSIONS[role] || [])];
    effective[role] = [...getEffectiveRolePermissions(role)];
  }

  return {
    defaults,
    overrides: rawOverrides,
    effective
  };
}

export async function updateConsoleRbacMatrix(
  actor: ConsoleActor,
  body: { overrides: Record<string, string[]> }
) {
  const input = body?.overrides || {};
  const nextOverrides: Record<string, string[]> = {};

  for (const [rawRole, rawPerms] of Object.entries(input)) {
    const role = rawRole.toUpperCase();
    if (!isValidRole(role) || role === "SUPERADMIN") continue;

    const cleaned = sanitizeRolePermissionsList(role, rawPerms);
    const defaultList = ROLE_PERMISSIONS[role] || [];
    if (!samePermissionSet(cleaned, defaultList)) {
      nextOverrides[role] = cleaned;
    }
  }

  await db
    .insert(schema.platformSettings)
    .values({
      id: "global",
      rbacRoleOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : null,
      updatedBy: actor.userId || null,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.id,
      set: {
        rbacRoleOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : null,
        updatedBy: actor.userId || null,
        updatedAt: new Date()
      }
    });

  setRolePermissionOverrides(nextOverrides);
  invalidateRbacOverridesCache();
  invalidateUserPermsCache();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "RBAC_MATRIX_UPDATE",
    metadata: {
      customizedRoles: Object.keys(nextOverrides)
    }
  });

  return getConsoleRbacMatrix();
}

export async function resetConsoleRbacMatrix(actor: ConsoleActor, role?: string) {
  const [row] = await db
    .select({ rbacRoleOverrides: schema.platformSettings.rbacRoleOverrides })
    .from(schema.platformSettings)
    .where(eq(schema.platformSettings.id, "global"))
    .limit(1);

  const current = { ...((row?.rbacRoleOverrides as Record<string, string[]> | null) || {}) };

  if (role && role.toUpperCase() !== "ALL") {
    const targetRole = role.toUpperCase();
    if (!isValidRole(targetRole) || targetRole === "SUPERADMIN") {
      throw new Error(`Role "${role}" tidak dapat di-reset.`);
    }
    delete current[targetRole];
  } else {
    for (const key of Object.keys(current)) delete current[key];
  }

  const nextVal = Object.keys(current).length > 0 ? current : null;

  await db
    .insert(schema.platformSettings)
    .values({
      id: "global",
      rbacRoleOverrides: nextVal,
      updatedBy: actor.userId || null,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.id,
      set: {
        rbacRoleOverrides: nextVal,
        updatedBy: actor.userId || null,
        updatedAt: new Date()
      }
    });

  setRolePermissionOverrides(nextVal);
  invalidateRbacOverridesCache();
  invalidateUserPermsCache();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "RBAC_MATRIX_RESET",
    metadata: { role: role ? role.toUpperCase() : "ALL" }
  });

  return getConsoleRbacMatrix();
}
