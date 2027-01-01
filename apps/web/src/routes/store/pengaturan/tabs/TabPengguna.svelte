<script lang="ts">
  import { Building2, Plus, ShieldCheck, Trash2, Users } from "lucide-svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import {
    USER_ROLE_SELECT_OPTIONS,
    getUserRoleSelectStyle,
    type PengaturanState
  } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<DataTable
  title="Manajemen Staf & Hak Akses"
  subtitle="Owner dapat mengubah peran (role) staf, mereset password, dan memindahkan cabang"
  totalCount={ctrl.sortedUsers.length}
  currentPage={ctrl.userPage}
  totalPages={ctrl.userTotalPages}
  pageSize={ctrl.USER_PAGE_SIZE}
  onPageChange={(p) => (ctrl.userPage = p)}
  bind:searchValue={ctrl.userSearchQuery}
  searchPlaceholder="Cari nama staf, username, email, peran..."
  emptyText="Belum ada pengguna terdaftar di database PostgreSQL."
>
  {#snippet badgeContent()}
    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-50 text-brand-blue border border-blue-100">
      {ctrl.sortedUsers.length} Users
    </span>
  {/snippet}

  {#snippet actions()}
    <button
      type="button"
      onclick={() => {
        ctrl.userModalError = "";
        ctrl.isAddUserModalOpen = true;
      }}
      class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-3 sm:py-1.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Tambah Pengguna</span>
    </button>
  {/snippet}

  {#snippet header()}
    <SortableTh key="fullName" label="Nama Lengkap" sortKey={ctrl.userSortKey} sortDirection={ctrl.userSortDirection} onsort={(s) => ctrl.handleUserSort(s)} />
    <SortableTh key="username" label="Username / Email" sortKey={ctrl.userSortKey} sortDirection={ctrl.userSortDirection} onsort={(s) => ctrl.handleUserSort(s)} />
    <SortableTh key="role" label="Peran (Role)" sortKey={ctrl.userSortKey} sortDirection={ctrl.userSortDirection} onsort={(s) => ctrl.handleUserSort(s)} />
    <SortableTh key="branchName" label="Cabang" sortKey={ctrl.userSortKey} sortDirection={ctrl.userSortDirection} onsort={(s) => ctrl.handleUserSort(s)} />
    <th class="py-3 px-4 text-center">Status</th>
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedUsers.length === 0}
      <tr>
        <td colspan="6" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <Users class="w-8 h-8 text-slate-300" />
            <span class="font-bold">Belum ada staf terdaftar pada apotek ini</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedUsers as u}
        <tr class="hover:bg-slate-50/50 transition-colors">
          <td class="py-3.5 px-4">
            <div class="font-bold text-slate-900">{u.fullName}</div>
            {#if u.phone}
              <div class="text-[10px] text-slate-400 font-mono">{u.phone}</div>
            {/if}
          </td>
          <td class="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
            <div class="font-bold text-slate-700">{u.username}</div>
            <div class="text-[10px]">{u.email}</div>
          </td>
          <td class="py-3.5 px-4 max-w-[180px]">
            {#if ctrl.canManageUsers && u.role !== "SUPERADMIN"}
              <Select
                size="sm"
                minMenuWidth={230}
                value={u.role}
                onchange={(newRole) => ctrl.handleUpdateUserRole(u.id, String(newRole))}
                options={USER_ROLE_SELECT_OPTIONS}
                class="w-36 [&>button]:!py-1 [&>button]:!px-2.5 [&>button]:!text-[11px] [&>button]:!font-bold [&>button]:!rounded-lg [&_span.truncate]:!text-current [&_svg]:!text-current {getUserRoleSelectStyle(u.role)}"
              />
            {:else}
              <span class="w-36 px-2.5 py-1 rounded text-[11px] font-bold {u.role === 'INVENTORY' ? 'text-blue-800' : u.role === 'FINANCE' ? 'text-pink-800' : u.role === 'GUEST' ? 'text-amber-900 border border-amber-300' : u.role === 'PHARMACIST' ? 'text-purple-800' : u.role === 'CASHIER' ? 'text-emerald-800' : 'text-slate-700'}">
                {u.role}
              </span>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-slate-600 font-semibold max-w-[200px]">
            {#if u.branchAssignmentMode === "MULTI" || (Array.isArray(u.allowedBranchIds) && u.allowedBranchIds.length >= 2)}
              <button
                type="button"
                onclick={() => ctrl.canManageUsers && ctrl.openUserBranchesModal(u)}
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold hover:bg-indigo-100 cursor-pointer"
                title="Klik untuk ubah penugasan multi-cabang"
              >
                <Building2 class="w-3 h-3 shrink-0" />
                <span class="truncate">{u.branchName}</span>
              </button>
            {:else if ctrl.canManageUsers && ctrl.branches.length > 0 && u.role !== "SUPERADMIN"}
              <Select
                size="sm"
                minMenuWidth={230}
                value={u.branchId || "ALL"}
                onchange={(newBranchId) => ctrl.handleUpdateUserBranch(u.id, String(newBranchId))}
                class="w-44 [&>button]:!py-1 [&>button]:!px-2.5 [&>button]:!text-[11px] [&>button]:!font-medium [&>button]:!rounded-lg"
                options={[
                  { value: "ALL", label: "🌐 ALL (Semua Cabang)" },
                  ...ctrl.branches.map((b) => ({ value: b.id, label: `${b.code} - ${b.name}` }))
                ]}
              />
            {:else}
              <span class="px-2.5 py-1 text-xs">{!u.branchId || u.branchId === "ALL" ? "🌐 Semua Cabang" : (ctrl.branches.find((b) => b.id === u.branchId)?.name || u.branchName || "Cabang Pusat")}</span>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if u.role === "GUEST"}
              <Badge type="WARNING" label="Pending" />
            {:else}
              <Badge type="SUCCESS" label="AKTIF" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-left">
            <div class="flex items-center justify-start gap-1.5">
              <button
                type="button"
                onclick={() => ctrl.openPasswordModal(u)}
                class="px-2 py-1 rounded-lg border border-slate-200 hover:border-brand-blue hover:bg-blue-50 text-slate-600 hover:text-brand-blue text-[11px] font-bold transition-all cursor-pointer"
                title="Ubah / Reset Password Staf"
              >
                Reset Password
              </button>
              {#if ctrl.canManageUsers && u.role !== "SUPERADMIN"}
                <button
                  type="button"
                  onclick={() => ctrl.openUserBranchesModal(u)}
                  class="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                  title="Atur Penugasan 1 Cabang / Multi-Cabang / Semua Cabang"
                >
                  <Building2 class="w-3.5 h-3.5" />
                  <span>Cabang</span>
                </button>
              {/if}
              <button
                type="button"
                onclick={() => ctrl.openPermissionsModal(u)}
                class="px-2 py-1 rounded-lg border border-purple-200 bg-purple-50/50 hover:bg-purple-100 text-purple-700 hover:text-purple-800 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                title="Atur Hak Akses & Izin Khusus"
              >
                <ShieldCheck class="w-3.5 h-3.5" />
                <span>Akses</span>
                {#if u.customPermissions && u.customPermissions.length > 0}
                  <span class="w-1.5 h-1.5 rounded-full bg-purple-600" title="{u.customPermissions.length} Izin Khusus"></span>
                {/if}
              </button>
              {#if (authStore.user?.role === "SUPERADMIN" || authStore.user?.role === "OWNER") && u.id !== authStore.user?.id}
                <button
                  type="button"
                  onclick={() => ctrl.handleDeleteUser(u.id, u.fullName)}
                  class="readonly p-1 rounded-lg border border-slate-200 hover:border-red-400 hover:bg-red-50 text-slate-400 hover:text-red-600 transition-all cursor-pointer"
                  title="Hapus Pengguna"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              {/if}
            </div>
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
