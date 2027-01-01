import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";

export async function saveMyProfileAction(form: {
  fullName: string;
  phone: string;
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!authStore.user?.id) return { ok: false, error: "" };
  if (!form.fullName.trim()) {
    return { ok: false, error: "Nama lengkap wajib diisi." };
  }
  if (form.newPassword) {
    if (form.newPassword.length < 6) {
      return { ok: false, error: "Password baru minimal 6 karakter." };
    }
    if (form.newPassword !== form.confirmPassword) {
      return { ok: false, error: "Konfirmasi password baru tidak cocok." };
    }
    if (!form.oldPassword) {
      return { ok: false, error: "Masukkan password saat ini untuk mengonfirmasi perubahan." };
    }

    const pwdRes = await api.auth.changePassword({
      oldPassword: form.oldPassword.trim(),
      newPassword: form.newPassword.trim()
    });
    if (!pwdRes.success) {
      return {
        ok: false,
        error: pwdRes.error || "Gagal mengubah password. Periksa password lama Anda."
      };
    }
  }

  const payload: Record<string, any> = {
    fullName: form.fullName.trim(),
    phone: form.phone.trim() || undefined
  };

  const res = await api.users.update(authStore.user.id, payload);
  if (!res.success) {
    return { ok: false, error: res.error || "Gagal menyimpan perubahan profil." };
  }

  authStore.setUserSession({
    ...authStore.user,
    fullName: payload.fullName,
    phone: payload.phone
  } as any);
  return { ok: true };
}

export async function createUserAction(
  form: {
    fullName: string;
    username: string;
    email: string;
    phone: string;
    role: string;
    password: string;
    branchId: string;
    branchMode?: "ALL" | "SINGLE" | "MULTI";
    allowedBranchIds?: string[];
  },
  branches: any[]
): Promise<{ ok: true; createdUser: any } | { ok: false; error: string }> {
  if (!form.fullName.trim() || !form.username.trim() || !form.password.trim()) {
    return { ok: false, error: "Nama lengkap, username, dan password wajib diisi." };
  }
  if (form.password.trim().length < 6) {
    return { ok: false, error: "Password minimal harus 6 karakter." };
  }

  const mode = form.branchMode || (form.branchId === "ALL" ? "ALL" : "SINGLE");
  const cleanAllowed =
    mode === "MULTI" && Array.isArray(form.allowedBranchIds)
      ? Array.from(new Set(form.allowedBranchIds.map((x) => x.trim()).filter(Boolean)))
      : [];

  if (mode === "MULTI" && cleanAllowed.length < 2) {
    return { ok: false, error: "Mode Beberapa Cabang Tertentu wajib memilih minimal 2 cabang." };
  }
  if (mode === "SINGLE" && (!form.branchId || form.branchId === "ALL")) {
    return { ok: false, error: "Mode Satu Cabang wajib memilih salah satu cabang." };
  }

  const targetBranch =
    mode === "ALL"
      ? undefined
      : mode === "MULTI"
        ? (form.branchId && cleanAllowed.includes(form.branchId) ? form.branchId : cleanAllowed[0])
        : form.branchId;

  const res = await api.users.create({
    fullName: form.fullName.trim(),
    username: form.username.trim().toLowerCase(),
    email: form.email.trim() || undefined,
    phone: form.phone.trim() || undefined,
    role: form.role,
    password: form.password.trim(),
    branchId: targetBranch,
    allowedBranchIds: mode === "MULTI" ? cleanAllowed : []
  });

  if (!res.success) {
    return { ok: false, error: res.error || "Gagal menambahkan pengguna baru" };
  }

  const branchObj = targetBranch ? branches.find((b) => b.id === targetBranch) : null;
  const fallbackMultiCodes = cleanAllowed
    .map((id) => branches.find((b) => b.id === id)?.code)
    .filter(Boolean);
  return {
    ok: true,
    createdUser: {
      ...res.data,
      branchId: targetBranch || "ALL",
      assignedBranchId: targetBranch || "ALL",
      allowedBranchIds: mode === "MULTI" ? cleanAllowed : [],
      allowedBranchCodes: mode === "MULTI" ? (res.data?.allowedBranchCodes || fallbackMultiCodes) : [],
      branchAssignmentMode: mode,
      branchName:
        mode === "MULTI"
          ? (res.data?.branchName || `${cleanAllowed.length} Cabang (${fallbackMultiCodes.join(", ")})`)
          : branchObj?.name || "Semua Cabang"
    }
  };
}

export async function saveServiceEntityAction(serviceForm: {
  id: string;
  code: string;
  name: string;
  category: string;
  tariff: number;
  description: string;
  isActive: boolean;
}): Promise<boolean> {
  if (!serviceForm.code.trim() || !serviceForm.name.trim()) {
    alertStore.warning("Validasi", "Kode dan Nama Layanan wajib diisi.");
    return false;
  }
  try {
    const res = await api.erp.saveService(serviceForm);
    if (res?.success) {
      alertStore.toast(res.message || "Layanan berhasil disimpan", "success");
      return true;
    }
    alertStore.danger("Gagal", res?.error || "Gagal menyimpan layanan");
    return false;
  } catch (e: any) {
    alertStore.danger("Gagal", e.message);
    return false;
  }
}

export async function deleteServiceEntityAction(s: any): Promise<boolean> {
  const confirmed = await alertStore.confirm({
    type: "danger",
    title: "Hapus Layanan Klinik",
    message: `Apakah Anda yakin ingin menghapus layanan "${s.name}"?`,
    confirmText: "Ya, Hapus",
    cancelText: "Batal"
  });
  if (!confirmed) return false;
  try {
    const res = await api.erp.deleteService(s.id);
    if (res?.success) {
      alertStore.toast("Layanan berhasil dihapus", "success");
      return true;
    }
    return false;
  } catch (e: any) {
    alertStore.danger("Gagal", e.message);
    return false;
  }
}

export async function saveCourierEntityAction(courierForm: {
  id: string;
  code: string;
  name: string;
  defaultFee: number;
  isActive: boolean;
}): Promise<boolean> {
  if (!courierForm.code.trim() || !courierForm.name.trim()) {
    alertStore.warning("Validasi", "Kode dan Nama Kurir wajib diisi.");
    return false;
  }
  try {
    const res = await api.erp.saveCourier(courierForm);
    if (res?.success) {
      alertStore.toast(res.message || "Kurir berhasil disimpan", "success");
      return true;
    }
    alertStore.danger("Gagal", res?.error || "Gagal menyimpan kurir");
    return false;
  } catch (e: any) {
    alertStore.danger("Gagal", e.message);
    return false;
  }
}

export async function deleteCourierEntityAction(c: any): Promise<boolean> {
  const confirmed = await alertStore.confirm({
    type: "danger",
    title: "Hapus Kurir / Ekspedisi",
    message: `Apakah Anda yakin ingin menghapus kurir/ekspedisi "${c.name}"?`,
    confirmText: "Ya, Hapus",
    cancelText: "Batal"
  });
  if (!confirmed) return false;
  try {
    const res = await api.erp.deleteCourier(c.id);
    if (res?.success) {
      alertStore.toast("Kurir berhasil dihapus", "success");
      return true;
    }
    return false;
  } catch (e: any) {
    alertStore.danger("Gagal", e.message);
    return false;
  }
}
