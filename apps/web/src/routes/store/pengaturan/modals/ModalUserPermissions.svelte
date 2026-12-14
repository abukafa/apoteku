<script lang="ts">
  import { AlertCircle, CheckCircle2, Search, ShieldCheck, X } from "lucide-svelte";
  import { ROLE_PERMISSIONS, type UserRole as CoreUserRole } from "@apoteku/core";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

{#if ctrl.isPermissionsModalOpen && ctrl.selectedUserForPermissions}
  {@const userRoleKey = (ctrl.selectedUserForPermissions.role === "INVENTORY_STAFF" ? "INVENTORY" : (ctrl.selectedUserForPermissions.role || "GUEST")) as CoreUserRole}
  {@const defaultRolePerms = ROLE_PERMISSIONS[userRoleKey] || []}
  {@const isSuperUser = userRoleKey === "SUPERADMIN"}

  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/60 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isPermissionsModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150 my-auto">
      <!-- HEADER -->
      <div class="flex items-start justify-between border-b border-slate-100 pb-3 shrink-0">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 border border-purple-100 flex items-center justify-center shrink-0">
            <ShieldCheck class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Atur Hak Akses Khusus Pengguna</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                {ctrl.selectedUserForPermissions.role}
              </span>
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">
              <span class="font-bold text-slate-700">{ctrl.selectedUserForPermissions.fullName}</span>
              <span class="font-mono text-slate-400">({ctrl.selectedUserForPermissions.username})</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (ctrl.isPermissionsModalOpen = false)}
          class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- ROLE INFO BANNER -->
      <div class="mt-3 p-3 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-blue-900 flex items-start gap-2.5 shrink-0">
        <AlertCircle class="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div class="leading-relaxed">
          {#if isSuperUser}
            <span class="font-bold">Akun Super Administrator memiliki akses tak terbatas (*) untuk modul standar.</span> Khusus izin berlabel <span class="px-1.5 py-0.5 bg-rose-100 text-rose-800 font-bold rounded text-[10px]">Wajib Custom Akses</span> (seperti <em>inventory:adjust</em>) tetap <strong>nonaktif secara default</strong> dan harus dicentang di bawah bila diizinkan.
          {:else}
            Izin bertanda <span class="px-1.5 py-0.5 bg-blue-100 text-blue-800 font-bold rounded text-[10px]">Bawaan Role</span> aktif otomatis sesuai peran <strong>{ctrl.selectedUserForPermissions.role}</strong>. Centang kotak di bawah untuk memberikan <strong>izin tambahan khusus</strong> (misal: <em>sales:void</em> atau <em>inventory:adjust</em> yang wajib diaktifkan manual).
          {/if}
        </div>
      </div>

      <!-- FILTER & SEARCH BAR -->
      <div class="mt-3 space-y-2 shrink-0">
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            bind:value={ctrl.permissionsSearch}
            placeholder="Cari izin (contoh: void, refund, opname, hutang, sipnap)..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:ring-2 focus:ring-purple-200 focus:border-purple-500"
          />
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden text-[11px]">
          {#each [
            { id: "ALL", label: "Semua Kategori" },
            { id: "POS", label: "Kasir POS" },
            { id: "SALES", label: "Penjualan & Resep" },
            { id: "INVENTORY", label: "Inventori & Stok" },
            { id: "PURCHASE", label: "Pengadaan & PBF" },
            { id: "RETURNS", label: "Retur" },
            { id: "FINANCE", label: "Keuangan" },
            { id: "REPORTS", label: "Laporan" },
            { id: "SETTINGS", label: "Pengaturan" }
          ] as cat}
            <button
              type="button"
              onclick={() => (ctrl.permissionsModalFilter = cat.id)}
              class="px-2.5 py-1 rounded-lg font-bold shrink-0 transition-all cursor-pointer {ctrl.permissionsModalFilter === cat.id ? 'bg-purple-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}"
            >
              {cat.label}
            </button>
          {/each}
        </div>
      </div>

      <!-- SCROLLABLE CHECKLIST AREA -->
      <div class="mt-3 flex-1 overflow-y-auto space-y-4 pr-1 min-h-[220px]">
        {#if ctrl.groupedPermissionDefinitions.length === 0}
          <div class="py-12 text-center text-xs text-slate-400 font-medium">
            Tidak ditemukan izin dengan kata kunci pencarian tersebut.
          </div>
        {:else}
          {#each ctrl.groupedPermissionDefinitions as group}
            <div class="space-y-2">
              <h4 class="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                <span>{group.label}</span>
              </h4>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {#each group.items as perm}
                  {@const requiresExplicitGrant = Boolean(perm.requiresExplicitGrant)}
                  {@const isGrantedByRole = !requiresExplicitGrant && (defaultRolePerms.includes("*") || defaultRolePerms.includes(perm.key))}
                  {@const isCustomChecked = ctrl.selectedPermissions.includes(perm.key)}
                  {@const isEffectiveActive = isGrantedByRole || isCustomChecked}
                  {@const isOwnerPrerogative = Boolean(perm.nonDelegable)}
                  {@const isLockedForEditor = isOwnerPrerogative && !ctrl.isSuperOrOwner}

                  <label
                    class="flex items-start gap-2.5 p-2.5 rounded-xl border transition-all select-none {isLockedForEditor ? 'opacity-55 cursor-not-allowed bg-slate-100/80 border-slate-200' : isEffectiveActive ? 'border-purple-200 bg-purple-50/30 cursor-pointer' : 'border-slate-100 bg-slate-50/50 hover:bg-slate-50 cursor-pointer'}"
                  >
                    <input
                      type="checkbox"
                      checked={isEffectiveActive}
                      disabled={isGrantedByRole || isLockedForEditor}
                      onchange={() => !isLockedForEditor && ctrl.togglePermission(perm.key)}
                      class="mt-0.5 rounded text-purple-600 focus:ring-purple-500 disabled:opacity-60 cursor-pointer"
                    />
                    <div class="flex-1 min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-xs font-bold text-slate-900">{perm.label}</span>
                        {#if isGrantedByRole}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-100 text-blue-700">
                            Bawaan Role
                          </span>
                        {:else if isCustomChecked}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-100 text-purple-700">
                            Khusus
                          </span>
                        {:else if requiresExplicitGrant}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-100 text-rose-700">
                            Wajib Custom Akses
                          </span>
                        {/if}
                        {#if isOwnerPrerogative}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-200 text-slate-700">
                            Prerogatif Owner
                          </span>
                        {/if}
                        {#if perm.isHighRisk}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-800">
                            Sensitif
                          </span>
                        {/if}
                      </div>
                      <code class="text-[10px] text-purple-700/80 font-mono block mt-0.5">{perm.key}</code>
                      <p class="text-[11px] text-slate-500 mt-0.5 leading-snug">{perm.description}</p>
                    </div>
                  </label>
                {/each}
              </div>
            </div>
          {/each}
        {/if}
      </div>

      <!-- FOOTER -->
      <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <span class="text-xs font-bold text-slate-600">
            {ctrl.selectedPermissions.length} Izin Khusus Dipilih
          </span>
          {#if ctrl.selectedPermissions.length > 0}
            <button
              type="button"
              onclick={() => ctrl.resetToRoleDefault()}
              class="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
            >
              Reset ke Bawaan
            </button>
          {/if}
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => (ctrl.isPermissionsModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => ctrl.handleSavePermissions()}
            disabled={ctrl.isSavingPermissions}
            class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            {#if ctrl.isSavingPermissions}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan...</span>
            {:else}
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Simpan Hak Akses</span>
            {/if}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
