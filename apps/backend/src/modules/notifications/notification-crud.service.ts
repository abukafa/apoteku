import { db, schema } from "@apoteku/db/client";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { normalizeStoreActionUrl } from "@apoteku/core";

export interface ListNotificationsParams {
  tenantId?: string;
  branchId?: string;
  userId?: string;
  role?: string;
  limit?: number;
  onlyUnread?: boolean;
  category?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const toValidNotificationUuid = (val?: string | null): string | undefined =>
  val && UUID_REGEX.test(val.trim()) ? val.trim() : undefined;

export async function listNotifications(params: ListNotificationsParams) {
  const {
    tenantId: rawTenantId,
    branchId: rawBranchId,
    userId,
    role = "ALL",
    limit = 30,
    onlyUnread = false,
    category
  } = params;

  const targetTenantId = toValidNotificationUuid(rawTenantId);
  if (!targetTenantId) {
    return { notifications: [], unreadCount: 0 };
  }

  let targetBranchId = toValidNotificationUuid(rawBranchId);
  if (!targetBranchId && rawBranchId !== "ALL" && userId && toValidNotificationUuid(userId)) {
    const [userRow] = await db
      .select({ branchId: schema.users.branchId })
      .from(schema.users)
      .where(and(eq(schema.users.id, userId), eq(schema.users.tenantId, targetTenantId)))
      .limit(1);
    if (userRow?.branchId) targetBranchId = userRow.branchId;
  }

  const isSuperOrOwner = role === "SUPERADMIN" || role === "OWNER";
  const audienceConditions = [
    userId ? eq(schema.notifications.userId, userId) : sql`FALSE`,
    and(
      isNull(schema.notifications.userId),
      targetBranchId && !isSuperOrOwner
        ? or(isNull(schema.notifications.branchId), eq(schema.notifications.branchId, targetBranchId))
        : sql`TRUE`,
      role && !isSuperOrOwner
        ? or(
            isNull(schema.notifications.targetRole),
            eq(schema.notifications.targetRole, "ALL"),
            eq(schema.notifications.targetRole, role)
          )
        : sql`TRUE`
    )
  ];

  const whereConditions = [
    eq(schema.notifications.tenantId, targetTenantId),
    or(...audienceConditions)
  ];

  if (category && category !== "ALL") {
    whereConditions.push(eq(schema.notifications.category, category));
  }

  const rows = await db
    .select({
      id: schema.notifications.id,
      tenantId: schema.notifications.tenantId,
      branchId: schema.notifications.branchId,
      userId: schema.notifications.userId,
      targetRole: schema.notifications.targetRole,
      title: schema.notifications.title,
      message: schema.notifications.message,
      category: schema.notifications.category,
      type: schema.notifications.type,
      severity: schema.notifications.severity,
      actionUrl: schema.notifications.actionUrl,
      metadata: schema.notifications.metadata,
      isReadDirect: schema.notifications.isRead,
      readAtDirect: schema.notifications.readAt,
      hasReadReceipt: sql<boolean>`CASE WHEN ${schema.notificationReads.id} IS NOT NULL THEN TRUE ELSE FALSE END`,
      receiptReadAt: schema.notificationReads.readAt,
      createdAt: schema.notifications.createdAt
    })
    .from(schema.notifications)
    .leftJoin(
      schema.notificationReads,
      and(
        eq(schema.notificationReads.notificationId, schema.notifications.id),
        userId ? eq(schema.notificationReads.userId, userId) : sql`FALSE`
      )
    )
    .where(and(...whereConditions))
    .orderBy(desc(schema.notifications.createdAt))
    .limit(limit);

  const formatted = rows.map((r) => {
    const isRead = r.userId ? r.isReadDirect : r.hasReadReceipt;
    const readAt = r.userId ? r.readAtDirect : r.hasReadReceipt ? r.receiptReadAt : null;
    return {
      id: r.id,
      tenantId: r.tenantId,
      branchId: r.branchId,
      title: r.title,
      message: r.message,
      category: r.category,
      type: r.type,
      severity: r.severity,
      actionUrl: normalizeStoreActionUrl(r.actionUrl),
      metadata: r.metadata,
      unread: !isRead,
      readAt: readAt ? new Date(readAt).toISOString() : null,
      createdAt: new Date(r.createdAt).toISOString()
    };
  });

  const unreadCount = formatted.filter((item) => item.unread).length;
  const result = onlyUnread ? formatted.filter((item) => item.unread) : formatted;

  return {
    notifications: result,
    unreadCount
  };
}

export async function markNotificationAsRead(
  notificationId: string,
  userId?: string,
  tenantId?: string
) {
  const validTenantId = toValidNotificationUuid(tenantId);
  const [notif] = await db
    .select()
    .from(schema.notifications)
    .where(
      validTenantId
        ? and(eq(schema.notifications.id, notificationId), eq(schema.notifications.tenantId, validTenantId))
        : eq(schema.notifications.id, notificationId)
    )
    .limit(1);

  if (!notif) return { success: false, error: "Notifikasi tidak ditemukan" };

  const now = new Date();

  if (notif.userId && userId && notif.userId === userId) {
    await db
      .update(schema.notifications)
      .set({ isRead: true, readAt: now })
      .where(eq(schema.notifications.id, notificationId));
  } else if (userId) {
    await db
      .insert(schema.notificationReads)
      .values({
        notificationId,
        userId,
        readAt: now
      })
      .onConflictDoNothing();
  } else {
    await db
      .update(schema.notifications)
      .set({ isRead: true, readAt: now })
      .where(eq(schema.notifications.id, notificationId));
  }

  return { success: true };
}

export async function markAllNotificationsAsRead(params: {
  tenantId?: string;
  branchId?: string;
  userId?: string;
  role?: string;
}) {
  const { tenantId, branchId: rawBranchId, userId, role = "ALL" } = params;
  const branchId = toValidNotificationUuid(rawBranchId);
  if (!userId) {
    return { success: false, error: "User ID diperlukan" };
  }

  await db
    .update(schema.notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(schema.notifications.userId, userId),
        eq(schema.notifications.isRead, false)
      )
    );

  const broadcastRows = await db
    .select({ id: schema.notifications.id })
    .from(schema.notifications)
    .leftJoin(
      schema.notificationReads,
      and(
        eq(schema.notificationReads.notificationId, schema.notifications.id),
        eq(schema.notificationReads.userId, userId)
      )
    )
    .where(
      and(
        tenantId ? eq(schema.notifications.tenantId, tenantId) : sql`TRUE`,
        isNull(schema.notifications.userId),
        branchId && role !== "SUPERADMIN" && role !== "OWNER"
          ? or(isNull(schema.notifications.branchId), eq(schema.notifications.branchId, branchId))
          : sql`TRUE`,
        role && role !== "SUPERADMIN" && role !== "OWNER"
          ? or(
              isNull(schema.notifications.targetRole),
              eq(schema.notifications.targetRole, "ALL"),
              eq(schema.notifications.targetRole, role)
            )
          : sql`TRUE`,
        isNull(schema.notificationReads.id)
      )
    )
    .limit(100);

  if (broadcastRows.length > 0) {
    const now = new Date();
    const insertValues = broadcastRows.map((r) => ({
      notificationId: r.id,
      userId,
      readAt: now
    }));

    for (const val of insertValues) {
      await db.insert(schema.notificationReads).values(val).onConflictDoNothing();
    }
  }

  return { success: true };
}

export async function deleteSingleNotification(notificationId: string, tenantId?: string) {
  const validTenantId = toValidNotificationUuid(tenantId);
  if (!validTenantId) {
    throw new Error("Tenant aktif tidak valid untuk menghapus notifikasi");
  }
  await db
    .delete(schema.notifications)
    .where(and(eq(schema.notifications.id, notificationId), eq(schema.notifications.tenantId, validTenantId)));
  return { success: true };
}

export async function clearReadNotificationsList(params: {
  tenantId?: string;
  branchId?: string;
  userId?: string;
  role?: string;
}) {
  const { tenantId, userId, role = "ALL" } = params;
  const isSuperOrOwner = role === "SUPERADMIN" || role === "OWNER";

  if (userId) {
    await db
      .delete(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, userId),
          eq(schema.notifications.isRead, true)
        )
      );
  }

  if (isSuperOrOwner && userId) {
    await db
      .delete(schema.notifications)
      .where(
        and(
          tenantId ? eq(schema.notifications.tenantId, tenantId) : sql`TRUE`,
          isNull(schema.notifications.userId),
          sql`EXISTS (SELECT 1 FROM notification_reads nr WHERE nr.notification_id = notifications.id AND nr.user_id = ${userId})`
        )
      );
  }

  return { success: true };
}

export async function clearAllNotificationsList(params: {
  tenantId?: string;
  branchId?: string;
  userId?: string;
  role?: string;
}) {
  const { tenantId, userId, role = "ALL" } = params;
  const validTenantId = toValidNotificationUuid(tenantId);
  if (!validTenantId) {
    return { success: false, error: "Tenant aktif tidak valid" };
  }
  const isSuperOrOwner = role === "SUPERADMIN" || role === "OWNER";

  if (isSuperOrOwner) {
    await db
      .delete(schema.notifications)
      .where(eq(schema.notifications.tenantId, validTenantId));
  } else if (userId && toValidNotificationUuid(userId)) {
    await db
      .delete(schema.notifications)
      .where(
        and(
          eq(schema.notifications.tenantId, validTenantId),
          eq(schema.notifications.userId, userId)
        )
      );
  }

  return { success: true };
}

export async function createSingleNotification(data: {
  tenantId: string;
  branchId?: string;
  userId?: string;
  targetRole?: string;
  title: string;
  message: string;
  category: "INVENTORY" | "PROCUREMENT" | "FINANCE" | "SHIFT" | "COMPLIANCE" | "SYSTEM";
  type: string;
  severity?: "INFO" | "WARNING" | "DANGER" | "SUCCESS";
  actionUrl?: string;
  metadata?: Record<string, any>;
}) {
  const [created] = await db
    .insert(schema.notifications)
    .values({
      tenantId: data.tenantId,
      branchId: data.branchId || null,
      userId: data.userId || null,
      targetRole: data.targetRole || "ALL",
      title: data.title,
      message: data.message,
      category: data.category,
      type: data.type,
      severity: data.severity || "INFO",
      actionUrl: data.actionUrl || null,
      metadata: data.metadata || null
    })
    .returning();

  return created;
}
