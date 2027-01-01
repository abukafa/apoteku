import { resolveEffectivePermissions } from "@apoteku/core";
import { localDb } from "@apoteku/db/client-indexeddb";
import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";

export async function readOfflineDiagnosticsSnapshot() {
  const [pCount, bCount, sCount, pendCount] = await Promise.all([
    localDb.products.count().catch(() => 0),
    localDb.batchStocks.count().catch(() => 0),
    localDb.branchStocks.count().catch(() => 0),
    localDb.pendingSales.count().catch(() => 0)
  ]);

  let storageUsedMB = 0;
  let storageQuotaGB = 0;
  if (typeof navigator !== "undefined" && navigator?.storage?.estimate) {
    const est = await navigator.storage.estimate();
    storageUsedMB = Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10;
    storageQuotaGB = Math.round(((est.quota || 0) / (1024 * 1024 * 1024)) * 10) / 10;
  }

  return {
    productCount: pCount,
    batchCount: bCount,
    branchStockCount: sCount,
    pendingSaleCount: pendCount,
    storageUsedMB,
    storageQuotaGB,
    isLoaded: true
  };
}

export async function saveUserPermissionsAction(
  targetUser: any,
  selectedPermissions: string[],
  users: any[]
): Promise<{ ok: boolean; users: any[] }> {
  const res = await api.users.update(targetUser.id, {
    customPermissions: selectedPermissions
  });
  if (!res.success) {
    alertStore.toast(res.error || "Gagal menyimpan hak akses", "danger");
    return { ok: false, users };
  }

  const combinedPerms = resolveEffectivePermissions(targetUser.role, selectedPermissions);
  const updatedUsers = users.map((u) =>
    u.id === targetUser.id
      ? { ...u, customPermissions: selectedPermissions, permissions: combinedPerms }
      : u
  );

  try {
    const raw = localStorage.getItem("apoteku_saved_accounts");
    if (raw) {
      const list = JSON.parse(raw);
      const updatedList = list.map((a: any) =>
        a.id === targetUser.id
          ? { ...a, customPermissions: selectedPermissions, permissions: combinedPerms }
          : a
      );
      localStorage.setItem("apoteku_saved_accounts", JSON.stringify(updatedList));
    }
  } catch (_) {}

  if (authStore.user && authStore.user.id === targetUser.id) {
    authStore.setUserSession({
      ...authStore.user,
      customPermissions: selectedPermissions,
      permissions: combinedPerms
    });
  }

  alertStore.toast(`Hak akses khusus untuk ${targetUser.fullName} berhasil disimpan!`, "success");
  return { ok: true, users: updatedUsers };
}

export async function updateUserRoleAction(
  userId: string,
  newRole: string,
  users: any[]
): Promise<{ ok: boolean; users: any[]; message?: string }> {
  const res = await api.users.update(userId, { role: newRole });
  if (!res.success) {
    alertStore.danger("Gagal Mengubah Peran", res.error || "Gagal menyimpan perubahan peran pengguna.");
    return { ok: false, users: users.map((u) => ({ ...u })) };
  }

  const updatedPerms = res.data?.permissions;
  const updatedUsers = users.map((u) =>
    u.id === userId
      ? { ...u, role: newRole, ...(Array.isArray(updatedPerms) ? { permissions: updatedPerms } : {}) }
      : u
  );

  if (authStore.user?.id === userId) {
    authStore.setUserSession({
      ...authStore.user,
      role: newRole as any,
      ...(Array.isArray(updatedPerms) ? { permissions: updatedPerms } : {})
    });
  }

  const msg = `Peran pengguna berhasil diubah ke ${newRole}`;
  alertStore.toast(msg, "success");
  return { ok: true, users: updatedUsers, message: msg };
}

export async function updateUserBranchAction(
  userId: string,
  normalizedBranchId: string,
  users: any[],
  branches: any[]
): Promise<{ ok: boolean; users: any[]; message?: string }> {
  const branchIdToSend = normalizedBranchId === "ALL" ? null : normalizedBranchId;
  const res = await api.users.update(userId, { branchId: branchIdToSend as any });
  if (!res.success) {
    alertStore.danger("Gagal Mengubah Cabang", res.error || "Gagal menyimpan perubahan cabang staf.");
    return { ok: false, users: users.map((u) => ({ ...u })) };
  }

  const br = branches.find((b) => b.id === normalizedBranchId);
  const branchName =
    normalizedBranchId === "ALL"
      ? "Semua Cabang"
      : res.data?.branchName && res.data.branchName !== "Cabang Apotek"
        ? res.data.branchName
        : br?.name || "Cabang Apotek";

  const updatedUsers = users.map((u) =>
    u.id === userId
      ? {
          ...u,
          branchId: normalizedBranchId,
          assignedBranchId: normalizedBranchId,
          allowedBranchIds: [],
          allowedBranchCodes: [],
          branchAssignmentMode: normalizedBranchId === "ALL" ? "ALL" : "SINGLE",
          branchName
        }
      : u
  );

  if (authStore.user?.id === userId) {
    authStore.setUserSession({
      ...authStore.user,
      branchId: normalizedBranchId,
      assignedBranchId: normalizedBranchId,
      allowedBranchIds: undefined,
      branchName
    });
  }

  const msg = `Cabang penugasan berhasil diubah ke ${branchName}`;
  alertStore.toast(msg, "success");
  return { ok: true, users: updatedUsers, message: msg };
}

export async function saveUserBranchesAction(
  userId: string,
  mode: "ALL" | "SINGLE" | "MULTI",
  singleBranchId: string,
  allowedBranchIds: string[],
  users: any[],
  branches: any[]
): Promise<{ ok: boolean; users: any[]; message?: string; error?: string }> {
  const cleanAllowed = Array.from(new Set(allowedBranchIds.map((x) => x.trim()).filter(Boolean)));
  if (mode === "MULTI" && cleanAllowed.length < 2) {
    return { ok: false, users, error: "Pilih minimal 2 cabang untuk mode Beberapa Cabang Tertentu." };
  }
  if (mode === "SINGLE" && (!singleBranchId || singleBranchId === "ALL")) {
    return { ok: false, users, error: "Pilih cabang penugasan." };
  }

  const branchIdToSend =
    mode === "ALL"
      ? null
      : mode === "MULTI"
        ? (singleBranchId && cleanAllowed.includes(singleBranchId) ? singleBranchId : cleanAllowed[0])
        : singleBranchId;

  const res = await api.users.update(userId, {
    branchId: branchIdToSend as any,
    allowedBranchIds: mode === "MULTI" ? cleanAllowed : []
  });
  if (!res.success) {
    return { ok: false, users, error: res.error || "Gagal menyimpan penugasan cabang pengguna." };
  }

  const nextAllowed = mode === "MULTI" ? cleanAllowed : [];
  const nextCodes = nextAllowed
    .map((id) => branches.find((b) => b.id === id)?.code)
    .filter(Boolean);
  const singleBranchObj = branchIdToSend ? branches.find((b) => b.id === branchIdToSend) : null;
  const branchName =
    mode === "MULTI"
      ? res.data?.branchName || `${cleanAllowed.length} Cabang (${nextCodes.join(", ")})`
      : mode === "ALL"
        ? "Semua Cabang"
        : singleBranchObj?.name || res.data?.branchName || "Cabang Apotek";

  const normalizedBranchId = branchIdToSend || "ALL";
  const updatedUsers = users.map((u) =>
    u.id === userId
      ? {
          ...u,
          branchId: normalizedBranchId,
          assignedBranchId: normalizedBranchId,
          allowedBranchIds: nextAllowed,
          allowedBranchCodes: nextCodes,
          branchAssignmentMode: mode,
          branchName
        }
      : u
  );

  const msg = `Penugasan cabang berhasil diperbarui (${branchName})`;
  alertStore.toast(msg, "success");
  return { ok: true, users: updatedUsers, message: msg };
}
