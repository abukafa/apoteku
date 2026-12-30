<script lang="ts">
  import { onMount } from "svelte";
  import { ALL_ROLES, PERMISSION_DEFINITIONS, ROLE_LABELS } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import Modal from "$lib/components/ui/Modal.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import RbacMatrixViewer from "./RbacMatrixViewer.svelte";
  import {
    Users,
    ShieldCheck,
    KeyRound,
    UserPlus,
    Search,
    RefreshCw,
    CheckCircle2,
    Ban,
    SlidersHorizontal
  } from "lucide-svelte";

  type TabId = "platform" | "directory" | "matrix";

  interface ConsoleUserRow {
    id: string;
    tenantId: string | null;
    tenantName: string | null;
    subdomain: string | null;
    username: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    role: string;
    customPermissions: string[];
    isActive: boolean;
    createdAt: string;
  }

  let activeTab = $state<TabId>("platform");
  let isLoading = $state(false);
  let users = $state<ConsoleUserRow[]>([]);
  let total = $state(0);
  let search = $state("");
  let roleFilter = $state("ALL");

  // Modal Tambah Superadmin
  let showAddModal = $state(false);
  let isCreating = $state(false);
  let formFullName = $state("");
  let formUsername = $state("");
  let formEmail = $state("");
  let formPhone = $state("");
  let formPassword = $state("");

  // Modal Kelola Akses / Reset Password
  let editingUser = $state<ConsoleUserRow | null>(null);
  let editCustomPerms = $state<string[]>([]);
  let editResetPassword = $state("");
  let isSavingEdit = $state(false);

  const roleFilterOptions = [
    { value: "ALL", label: "Semua Role" },
    ...ALL_ROLES.map((r) => ({ value: r, label: `${r} — ${ROLE_LABELS[r]}` }))
  ];

  async function loadUsers() {
    if (activeTab === "matrix") return;
    isLoading = true;
    try {
      const res = await api.console.getRbacUsers({
        scope: activeTab === "platform" ? "platform" : "all",
        search: search.trim() || undefined,
        role: activeTab === "directory" && roleFilter !== "ALL" ? roleFilter : undefined,
        limit: 50
      });
      if (res.success && res.data) {
        users = res.data.items || [];
        total = Number(res.data.total || 0);
      } else {
        alertStore.toast(res.error || "Gagal memuat daftar pengguna.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal memuat daftar pengguna.", "danger");
    } finally {
      isLoading = false;
    }
  }

  function switchTab(next: TabId) {
    activeTab = next;
    search = "";
    roleFilter = "ALL";
    if (next !== "matrix") loadUsers();
  }

  async function handleCreateSuperadmin(e: Event) {
    e.preventDefault();
    isCreating = true;
    try {
      const res = await api.console.createPlatformSuperadmin({
        fullName: formFullName,
        username: formUsername,
        email: formEmail,
        phone: formPhone || undefined,
        password: formPassword
      });
      if (res.success) {
        alertStore.toast("Akun Superadmin baru berhasil dibuat.", "success");
        showAddModal = false;
        formFullName = "";
        formUsername = "";
        formEmail = "";
        formPhone = "";
        formPassword = "";
        await loadUsers();
      } else {
        alertStore.toast(res.error || "Gagal membuat akun Superadmin.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal membuat akun Superadmin.", "danger");
    } finally {
      isCreating = false;
    }
  }

  async function toggleUserActive(u: ConsoleUserRow) {
    try {
      const res = await api.console.updateRbacUserAccess(u.id, { isActive: !u.isActive });
      if (res.success) {
        alertStore.toast(`Akun ${u.username} ${!u.isActive ? "diaktifkan" : "dinonaktifkan"}.`, "success");
        await loadUsers();
      } else {
        alertStore.toast(res.error || "Gagal mengubah status akun.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal mengubah status akun.", "danger");
    }
  }

  function openEditModal(u: ConsoleUserRow) {
    editingUser = u;
    editCustomPerms = [...(u.customPermissions || [])];
    editResetPassword = "";
  }

  function togglePerm(key: string) {
    if (editCustomPerms.includes(key)) {
      editCustomPerms = editCustomPerms.filter((k) => k !== key);
    } else {
      editCustomPerms = [...editCustomPerms, key];
    }
  }

  async function saveEditModal(e: Event) {
    e.preventDefault();
    if (!editingUser) return;
    isSavingEdit = true;
    try {
      const payload: { customPermissions: string[]; resetPassword?: string } = {
        customPermissions: editCustomPerms
      };
      if (editResetPassword.trim()) payload.resetPassword = editResetPassword.trim();

      const res = await api.console.updateRbacUserAccess(editingUser.id, payload);
      if (res.success) {
        alertStore.toast(`Akses ${editingUser.username} berhasil diperbarui.`, "success");
        editingUser = null;
        await loadUsers();
      } else {
        alertStore.toast(res.error || "Gagal memperbarui akses pengguna.", "danger");
      }
    } catch (err: any) {
      alertStore.toast(err?.message || "Gagal memperbarui akses pengguna.", "danger");
    } finally {
      isSavingEdit = false;
    }
  }

  onMount(() => {
    loadUsers();
  });
</script>

<div class="space-y-5">
  <!-- Header -->
  <div class="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
    <div class="min-w-0 flex-1">
      <h1 class="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
        <span class="sm:hidden">Tim &amp; RBAC</span>
        <span class="hidden sm:inline">Tim Platform &amp; Matriks RBAC</span>
      </h1>
      <p class="text-[11px] sm:text-xs text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        Kelola operator Superadmin, audit direktori akun lintas tenant, dan tinjau matriks izin terpusat.
      </p>
    </div>
    {#if activeTab === "platform"}
      <button
        type="button"
        onclick={() => (showAddModal = true)}
        class="inline-flex items-center gap-1.5 h-8 sm:h-9 px-3 sm:px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm shrink-0"
      >
        <UserPlus class="w-3.5 h-3.5" />
        <span class="sm:hidden">Tambah</span>
        <span class="hidden sm:inline">Tambah Superadmin</span>
      </button>
    {/if}
  </div>

  <!-- Tabs -->
  <div class="flex flex-wrap gap-1.5 sm:gap-2 border-b border-slate-200 pb-3">
    <button
      type="button"
      onclick={() => switchTab("platform")}
      class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold transition-colors {activeTab ===
      'platform'
        ? 'bg-indigo-600 text-white shadow-sm'
        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
    >
      <ShieldCheck class="w-3.5 h-3.5" />
      <span class="sm:hidden">Platform</span>
      <span class="hidden sm:inline">Tim Platform (Superadmin)</span>
    </button>
    <button
      type="button"
      onclick={() => switchTab("directory")}
      class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold transition-colors {activeTab ===
      'directory'
        ? 'bg-indigo-600 text-white shadow-sm'
        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
    >
      <Users class="w-3.5 h-3.5" />
      <span class="sm:hidden">Direktori</span>
      <span class="hidden sm:inline">Direktori User Lintas Tenant</span>
    </button>
    <button
      type="button"
      onclick={() => switchTab("matrix")}
      class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold transition-colors {activeTab ===
      'matrix'
        ? 'bg-indigo-600 text-white shadow-sm'
        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
    >
      <KeyRound class="w-3.5 h-3.5" />
      <span class="sm:hidden">Matriks</span>
      <span class="hidden sm:inline">Matriks Hak Akses (RBAC)</span>
    </button>
  </div>

  {#if activeTab === "matrix"}
    <RbacMatrixViewer />
  {:else}
    <!-- Filter Bar -->
    <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm flex flex-wrap items-center gap-2.5 sm:gap-3">
      <div class="relative w-full sm:flex-1 sm:min-w-[220px]">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          bind:value={search}
          onkeydown={(e) => e.key === "Enter" && loadUsers()}
          placeholder="Cari nama, username, atau email..."
          class="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
        />
      </div>
      {#if activeTab === "directory"}
        <div class="w-full sm:w-60">
          <Select
            bind:value={roleFilter}
            options={roleFilterOptions}
            size="sm"
            variant="white"
            onchange={() => loadUsers()}
          />
        </div>
      {/if}
      <button
        type="button"
        onclick={loadUsers}
        class="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
      >
        <RefreshCw class="w-3.5 h-3.5 {isLoading ? 'animate-spin' : ''}" />
        <span class="sm:hidden">Refresh</span>
        <span class="hidden sm:inline">Muat Ulang</span>
      </button>
      <div class="text-xs text-slate-500 ml-auto">
        Total: <span class="font-bold text-slate-900">{total}</span>
      </div>
    </div>

    <!-- Users Table -->
    <div class="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-xs text-left">
          <thead class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
            <tr>
              <th class="px-3 sm:px-4 py-3">Pengguna</th>
              <th class="px-2 sm:px-4 py-3">Role</th>
              {#if activeTab === "directory"}
                <th class="hidden md:table-cell px-4 py-3">Tenant Apotek</th>
              {/if}
              <th class="hidden sm:table-cell px-4 py-3">Status</th>
              <th class="px-3 sm:px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#if isLoading}
              <tr>
                <td colspan={activeTab === "directory" ? 5 : 4} class="px-4 py-8 text-center text-slate-400">
                  Memuat data pengguna...
                </td>
              </tr>
            {:else if users.length === 0}
              <tr>
                <td colspan={activeTab === "directory" ? 5 : 4} class="px-4 py-8 text-center text-slate-400">
                  Tidak ada akun yang cocok dengan filter.
                </td>
              </tr>
            {:else}
              {#each users as u (u.id)}
                {@const isSelf = authStore.user?.id === u.id}
                <tr class="hover:bg-slate-50/70">
                  <td class="px-3 sm:px-4 py-3 max-w-[160px] sm:max-w-none">
                    <div class="font-bold text-slate-900 flex items-center gap-1 min-w-0">
                      <span class="sm:hidden w-2 h-2 rounded-full shrink-0 {u.isActive ? 'bg-emerald-500' : 'bg-rose-500'}"></span>
                      <span class="truncate">{u.fullName}</span>
                      {#if isSelf}
                        <span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] sm:text-[10px] shrink-0">Anda</span>
                      {/if}
                    </div>
                    <div class="text-[10px] sm:text-[11px] text-slate-500 font-mono truncate">@{u.username}<span class="hidden sm:inline"> • {u.email || "-"}</span></div>
                    {#if activeTab === "directory" && u.tenantName}
                      <div class="md:hidden text-[10px] text-slate-500 truncate">{u.tenantName}</div>
                    {/if}
                  </td>
                  <td class="px-2 sm:px-4 py-3 whitespace-nowrap">
                    <span class="px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                      {u.role}
                    </span>
                    {#if u.customPermissions.length > 0}
                      <div class="hidden sm:block text-[10px] text-amber-700 mt-1 font-medium">
                        +{u.customPermissions.length} custom izin ({u.customPermissions.slice(0, 2).join(", ")}{u.customPermissions.length > 2 ? "..." : ""})
                      </div>
                      <div class="sm:hidden text-[9px] text-amber-700 mt-0.5 font-medium">
                        +{u.customPermissions.length} izin
                      </div>
                    {/if}
                  </td>
                  {#if activeTab === "directory"}
                    <td class="hidden md:table-cell px-4 py-3">
                      {#if u.tenantName}
                        <div class="font-semibold text-slate-800">{u.tenantName}</div>
                        <div class="text-[10px] text-slate-500 font-mono">{u.subdomain}.apoteku.id</div>
                      {:else}
                        <span class="text-slate-400 italic">Platform Global</span>
                      {/if}
                    </td>
                  {/if}
                  <td class="hidden sm:table-cell px-4 py-3">
                    {#if u.isActive}
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 class="w-3 h-3" /> Aktif
                      </span>
                    {:else}
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <Ban class="w-3 h-3" /> Nonaktif
                      </span>
                    {/if}
                  </td>
                  <td class="px-3 sm:px-4 py-3 text-right whitespace-nowrap space-x-1 sm:space-x-1.5">
                    <button
                      type="button"
                      onclick={() => openEditModal(u)}
                      class="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[10px] sm:text-[11px] font-semibold text-slate-700"
                    >
                      <SlidersHorizontal class="w-3 h-3" />
                      <span class="sm:hidden">Akses</span>
                      <span class="hidden sm:inline">Akses &amp; Sandi</span>
                    </button>
                    {#if !isSelf}
                      <button
                        type="button"
                        onclick={() => toggleUserActive(u)}
                        class="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg border text-[10px] sm:text-[11px] font-semibold {u.isActive
                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}"
                      >
                        <span class="sm:hidden">{u.isActive ? "Off" : "On"}</span>
                        <span class="hidden sm:inline">{u.isActive ? "Nonaktifkan" : "Aktifkan"}</span>
                      </button>
                    {/if}
                  </td>
                </tr>
              {/each}
            {/if}
          </tbody>
        </table>
      </div>
    </div>
  {/if}
</div>

<!-- Modal Tambah Superadmin -->
<Modal isOpen={showAddModal} onClose={() => (showAddModal = false)} title="Tambah Akun Superadmin Platform" maxWidth="md">
  <form onsubmit={handleCreateSuperadmin} class="space-y-3.5 text-xs">
    <div>
      <label for="sa-name" class="block font-semibold text-slate-700 mb-1">Nama Lengkap</label>
      <input id="sa-name" type="text" required bind:value={formFullName} class="w-full h-9 px-3 rounded-lg border border-slate-200" placeholder="Budi Santoso" />
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label for="sa-user" class="block font-semibold text-slate-700 mb-1">Username</label>
        <input id="sa-user" type="text" required bind:value={formUsername} class="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono" placeholder="budi.admin" />
      </div>
      <div>
        <label for="sa-phone" class="block font-semibold text-slate-700 mb-1">No. HP / WA (Opsional)</label>
        <input id="sa-phone" type="text" bind:value={formPhone} class="w-full h-9 px-3 rounded-lg border border-slate-200" placeholder="0812..." />
      </div>
    </div>
    <div>
      <label for="sa-email" class="block font-semibold text-slate-700 mb-1">Email</label>
      <input id="sa-email" type="email" required bind:value={formEmail} class="w-full h-9 px-3 rounded-lg border border-slate-200" placeholder="budi@apoteku.id" />
    </div>
    <div>
      <label for="sa-pass" class="block font-semibold text-slate-700 mb-1">Password Awal (min. 6 karakter)</label>
      <input id="sa-pass" type="password" required minlength="6" bind:value={formPassword} class="w-full h-9 px-3 rounded-lg border border-slate-200" />
    </div>
    <div class="flex justify-end gap-2 pt-2">
      <button type="button" onclick={() => (showAddModal = false)} class="h-9 px-3.5 rounded-lg border border-slate-200 text-slate-600 font-semibold">
        Batal
      </button>
      <button type="submit" disabled={isCreating} class="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50">
        {isCreating ? "Menyimpan..." : "Simpan Superadmin"}
      </button>
    </div>
  </form>
</Modal>

<!-- Modal Edit Custom Permissions & Reset Sandi -->
<Modal isOpen={Boolean(editingUser)} onClose={() => (editingUser = null)} title={`Kelola Akses: ${editingUser?.fullName || ""}`} maxWidth="lg">
  {#if editingUser}
    <form onsubmit={saveEditModal} class="space-y-4 text-xs">
      <div>
        <label for="edit-pw" class="block font-semibold text-slate-700 mb-1">Reset Password Darurat (Opsional)</label>
        <input
          id="edit-pw"
          type="password"
          bind:value={editResetPassword}
          placeholder="Kosongkan jika tidak ingin mengubah password"
          class="w-full h-9 px-3 rounded-lg border border-slate-200"
        />
      </div>

      <div>
        <div class="font-semibold text-slate-700 mb-1.5">Custom Permissions (Explicit Grant / Tambahan)</div>
        <div class="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
          {#each PERMISSION_DEFINITIONS as def (def.key)}
            {@const checked = editCustomPerms.includes(def.key)}
            <label class="flex items-start gap-2.5 px-3 py-2 hover:bg-slate-50 cursor-pointer">
              <input type="checkbox" {checked} onchange={() => togglePerm(def.key)} class="mt-0.5 rounded border-slate-300 text-indigo-600" />
              <div class="min-w-0">
                <div class="font-semibold text-slate-800">
                  <code class="text-[11px] bg-slate-100 px-1 rounded">{def.key}</code> — {def.label}
                </div>
                <div class="text-[10px] text-slate-500">{def.description}</div>
              </div>
            </label>
          {/each}
        </div>
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick={() => (editingUser = null)} class="h-9 px-3.5 rounded-lg border border-slate-200 text-slate-600 font-semibold">
          Batal
        </button>
        <button type="submit" disabled={isSavingEdit} class="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50">
          {isSavingEdit ? "Menyimpan..." : "Simpan Perubahan"}
        </button>
      </div>
    </form>
  {/if}
</Modal>
