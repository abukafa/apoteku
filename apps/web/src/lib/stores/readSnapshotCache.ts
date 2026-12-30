import { browser } from "$app/environment";
import { localDb, type LocalReadSnapshot, type ReadSnapshotDataset } from "@apoteku/db/client-indexeddb";
import { api } from "../services/api.js";

const PRE_SYNC_THROTTLE_MS = 120_000;
let lastPreSyncAt = 0;
let activePreSyncPromise: Promise<void> | null = null;

export function normalizeSnapshotScope(tenantId?: string | null, branchId?: string | null): {
  tenantId: string;
  branchId: string;
} {
  return {
    tenantId: String(tenantId || "default").trim() || "default",
    branchId: String(branchId || "ALL").trim() || "ALL"
  };
}

export function buildSnapshotKey(
  tenantId: string | null | undefined,
  branchId: string | null | undefined,
  dataset: ReadSnapshotDataset
): string {
  const scope = normalizeSnapshotScope(tenantId, branchId);
  return `${scope.tenantId}:${scope.branchId}:${dataset}`;
}

export function sanitizeSnapshotList<T = any>(items: T[], maxItems = 250): T[] {
  if (!Array.isArray(items)) return [];
  try {
    return JSON.parse(JSON.stringify(items.slice(0, maxItems)));
  } catch {
    return [];
  }
}

export function filterSnapshotRowsByBranch<T extends Record<string, any>>(
  rows: T[],
  branchId?: string | null
): T[] {
  const cleanBranch = String(branchId || "").trim();
  if (!cleanBranch || cleanBranch === "ALL") return rows;
  return rows.filter((row) => !row?.branchId || row.branchId === cleanBranch);
}

export function formatSnapshotTimestamp(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export async function saveReadSnapshot(
  tenantId: string | null | undefined,
  branchId: string | null | undefined,
  dataset: ReadSnapshotDataset,
  items: any[],
  maxItems = 250
): Promise<string | null> {
  if (!browser) return null;
  const scope = normalizeSnapshotScope(tenantId, branchId);
  const key = buildSnapshotKey(scope.tenantId, scope.branchId, dataset);
  const syncedAt = new Date().toISOString();
  const entry: LocalReadSnapshot = {
    key,
    tenantId: scope.tenantId,
    branchId: scope.branchId,
    dataset,
    data: sanitizeSnapshotList(items, maxItems),
    syncedAt
  };
  try {
    await localDb.readSnapshots.put(entry);
    return syncedAt;
  } catch (err) {
    console.warn(`[ReadSnapshot] Gagal menyimpan snapshot ${dataset}:`, err);
    return null;
  }
}

export async function loadReadSnapshot<T = any>(
  tenantId: string | null | undefined,
  branchId: string | null | undefined,
  dataset: ReadSnapshotDataset
): Promise<{ data: T[]; syncedAt: string | null }> {
  if (!browser) return { data: [], syncedAt: null };
  const scope = normalizeSnapshotScope(tenantId, branchId);
  const exactKey = buildSnapshotKey(scope.tenantId, scope.branchId, dataset);

  try {
    const exact = await localDb.readSnapshots.get(exactKey);
    if (exact && Array.isArray(exact.data)) {
      return { data: exact.data as T[], syncedAt: exact.syncedAt || null };
    }

    // Fallback ke snapshot scope "ALL" milik tenant yang sama bila cabang spesifik belum pernah dibuka terpisah
    if (scope.branchId !== "ALL") {
      const allKey = buildSnapshotKey(scope.tenantId, "ALL", dataset);
      const allSnap = await localDb.readSnapshots.get(allKey);
      if (allSnap && Array.isArray(allSnap.data)) {
        return {
          data: filterSnapshotRowsByBranch(allSnap.data, scope.branchId) as T[],
          syncedAt: allSnap.syncedAt || null
        };
      }
    }
  } catch (err) {
    console.warn(`[ReadSnapshot] Gagal membaca snapshot ${dataset}:`, err);
  }
  return { data: [], syncedAt: null };
}

export async function clearTenantReadSnapshots(tenantId?: string | null): Promise<void> {
  if (!browser) return;
  try {
    if (tenantId) {
      await localDb.readSnapshots.where("tenantId").equals(tenantId).delete();
    } else {
      await localDb.readSnapshots.clear();
    }
    lastPreSyncAt = 0;
  } catch (err) {
    console.warn("[ReadSnapshot] Gagal membersihkan snapshot lokal:", err);
  }
}

export async function preSyncOfflineReadSnapshots(params: {
  tenantId?: string | null;
  branchId?: string | null;
  isAllBranches?: boolean;
  canReadSales?: boolean;
  canReadInventory?: boolean;
  canReadPrescription?: boolean;
  force?: boolean;
}): Promise<void> {
  if (!browser) return;
  const now = Date.now();
  if (!params.force && now - lastPreSyncAt < PRE_SYNC_THROTTLE_MS) return;
  if (activePreSyncPromise) return activePreSyncPromise;

  const tenantId = params.tenantId || "default";
  const singleBranchId = params.branchId && params.branchId !== "ALL" ? params.branchId : "";
  const multiScopeBranch = params.isAllBranches ? "ALL" : singleBranchId || "ALL";

  activePreSyncPromise = (async () => {
    try {
      const tasks: Promise<any>[] = [];

      if (params.canReadSales) {
        tasks.push(
          api.erp
            .getSales(250, multiScopeBranch)
            .then((res) => {
              if (res?.success && Array.isArray(res.data)) {
                return saveReadSnapshot(tenantId, multiScopeBranch, "sales", res.data, 250);
              }
            })
            .catch(() => null)
        );
      }

      if (params.canReadInventory && singleBranchId) {
        tasks.push(
          api.erp
            .getBundles(singleBranchId)
            .then((res) => {
              if (res?.success && Array.isArray(res.data)) {
                return saveReadSnapshot(tenantId, singleBranchId, "bundles", res.data, 250);
              }
            })
            .catch(() => null)
        );
      }

      if (params.canReadPrescription) {
        tasks.push(
          api.prescription
            .list({ branchId: multiScopeBranch, limit: 100 })
            .then((res) => {
              if (res?.success && Array.isArray(res.data)) {
                return saveReadSnapshot(tenantId, multiScopeBranch, "prescriptions", res.data, 100);
              }
            })
            .catch(() => null),
          api.prescription
            .listCounselings({ branchId: multiScopeBranch, limit: 100 })
            .then((res) => {
              if (res?.success && Array.isArray(res.data)) {
                return saveReadSnapshot(tenantId, multiScopeBranch, "counselings", res.data, 100);
              }
            })
            .catch(() => null),
          api.prescription
            .listDoctors()
            .then((res) => {
              if (res?.success && Array.isArray(res.data)) {
                return saveReadSnapshot(tenantId, "ALL", "doctors", res.data, 250);
              }
            })
            .catch(() => null)
        );
      }

      await Promise.all(tasks);
      lastPreSyncAt = Date.now();
    } finally {
      activePreSyncPromise = null;
    }
  })();

  return activePreSyncPromise;
}
