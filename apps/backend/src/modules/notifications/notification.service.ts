import {
  clearAllNotificationsList,
  clearReadNotificationsList,
  createSingleNotification,
  deleteSingleNotification,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type ListNotificationsParams
} from "./notification-crud.service.js";
import { syncSystemAlertsEngine } from "./notification-sync.service.js";

export type { ListNotificationsParams };

export const notificationService = {
  async listNotifications(params: ListNotificationsParams) {
    return listNotifications(params);
  },

  async markAsRead(notificationId: string, userId?: string, tenantId?: string) {
    return markNotificationAsRead(notificationId, userId, tenantId);
  },

  async markAllAsRead(params: {
    tenantId?: string;
    branchId?: string;
    userId?: string;
    role?: string;
  }) {
    return markAllNotificationsAsRead(params);
  },

  async deleteNotification(notificationId: string, tenantId?: string) {
    return deleteSingleNotification(notificationId, tenantId);
  },

  async clearReadNotifications(params: {
    tenantId?: string;
    branchId?: string;
    userId?: string;
    role?: string;
  }) {
    return clearReadNotificationsList(params);
  },

  async clearAllNotifications(params: {
    tenantId?: string;
    branchId?: string;
    userId?: string;
    role?: string;
  }) {
    return clearAllNotificationsList(params);
  },

  async createNotification(data: {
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
    return createSingleNotification(data);
  },

  async syncSystemAlerts(rawTenantId?: string, rawBranchId?: string) {
    return syncSystemAlertsEngine(rawTenantId, rawBranchId);
  }
};
