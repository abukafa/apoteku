import { Elysia } from "elysia";

/**
 * Shared derive helper untuk seluruh sub-router modul ERP agar kontrak context seragam (DRY).
 */
export function createErpRouter() {
  return new Elysia().derive(({ headers, tenant }: any) => {
    const tenantId = tenant?.tenantId || (headers?.["x-tenant-id"] as string) || undefined;
    const branchId = tenant?.branchId || (headers?.["x-branch-id"] as string) || undefined;
    const assignedBranchId = tenant?.assignedBranchId || undefined;
    const userId = tenant?.userId || (headers?.["x-user-id"] as string) || undefined;
    const userRole = (headers?.["x-user-role"] as string) || undefined;
    return { tenantId, branchId, assignedBranchId, userId, userRole };
  });
}
