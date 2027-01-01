<script lang="ts">
  import { Lock, UserCheck, X } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { portal } from "$lib/actions/portal";
  import { USER_ROLE_SELECT_OPTIONS, type PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<!-- MODAL UBAH / RESET PASSWORD STAF -->
{#if ctrl.isPasswordModalOpen && ctrl.selectedUserForPassword}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isPasswordModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Lock class="w-4 h-4 text-brand-blue" />
          <span>Reset Password: {ctrl.selectedUserForPassword.fullName}</span>
        </div>
        <button onclick={() => (ctrl.isPasswordModalOpen = false)} class="text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if ctrl.userModalError}
        <div class="p-2.5 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200">
          {ctrl.userModalError}
        </div>
      {/if}

      <div class="space-y-3 text-xs">
        <div>
          <label for="new-password-input" class="block font-bold text-slate-700 mb-1">Password Baru (Min. 6 Karakter)</label>
          <input
            id="new-password-input"
            type="password"
            bind:value={ctrl.newPasswordValue}
            placeholder="Masukkan password baru staf"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue transition-all"
          />
          <span class="text-[10px] text-slate-400 mt-1 block">Password staf akan otomatis di-hash dengan standar Argon2id</span>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onclick={() => (ctrl.isPasswordModalOpen = false)}
            class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => ctrl.handleSaveNewPassword()}
            class="px-4 py-1.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            Simpan Password
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL TAMBAH PENGGUNA BARU -->
{#if ctrl.isAddUserModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isAddUserModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <UserCheck class="w-4 h-4 text-brand-blue" />
          <span>Tambah Pengguna & Pegawai Baru</span>
        </div>
        <button onclick={() => (ctrl.isAddUserModalOpen = false)} class="text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if ctrl.userModalError}
        <div class="p-2.5 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200">
          {ctrl.userModalError}
        </div>
      {/if}

      <div class="space-y-3 text-xs">
        <div>
          <label for="nu-name" class="block font-bold text-slate-700 mb-1">Nama Lengkap</label>
          <input
            id="nu-name"
            type="text"
            bind:value={ctrl.newUserForm.fullName}
            placeholder="cth: Siti Rahmawati"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label for="nu-user" class="block font-bold text-slate-700 mb-1">Username</label>
            <input
              id="nu-user"
              type="text"
              bind:value={ctrl.newUserForm.username}
              placeholder="huruf kecil, cth: sitirahma"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label for="nu-password" class="block font-bold text-slate-700 mb-1">Password (6 Karakter)</label>
            <input
              id="nu-password"
              type="password"
              bind:value={ctrl.newUserForm.password}
              placeholder="Minimal 6 karakter"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label for="nu-role" class="block font-bold text-slate-700 mb-1">Peran / Hak Akses</label>
            <Select
              id="nu-role"
              bind:value={ctrl.newUserForm.role}
              options={USER_ROLE_SELECT_OPTIONS}
            />
          </div>
          <div>
            <label for="nu-branch-mode" class="block font-bold text-slate-700 mb-1">Mode Penugasan Cabang</label>
            <Select
              id="nu-branch-mode"
              bind:value={ctrl.newUserForm.branchMode}
              options={[
                { value: "ALL", label: "🌐 ALL (Semua Cabang)" },
                { value: "SINGLE", label: "Satu Cabang" },
                { value: "MULTI", label: "Beberapa Cabang Tertentu" }
              ]}
            />
          </div>
        </div>

        {#if ctrl.newUserForm.branchMode === "SINGLE"}
          <div>
            <label for="nu-branch" class="block font-bold text-slate-700 mb-1">Cabang Penugasan</label>
            <Select
              id="nu-branch"
              bind:value={ctrl.newUserForm.branchId}
              options={ctrl.branches.map((b: any) => ({
                value: b.id,
                label: `${b.code} - ${b.name}`
              }))}
            />
          </div>
        {:else if ctrl.newUserForm.branchMode === "MULTI"}
          <div class="space-y-1.5">
            <div class="font-bold text-slate-700">Pilih Cabang Penugasan (Minimal 2)</div>
            <div class="max-h-32 overflow-y-auto space-y-1 border border-slate-200 rounded-xl p-2 bg-slate-50">
              {#each ctrl.branches as b (b.id)}
                <label class="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ctrl.newUserForm.allowedBranchIds.includes(b.id)}
                    onchange={() => ctrl.toggleUserAllowedBranch(b.id, true)}
                    class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
                  />
                  <span class="font-mono font-bold text-brand-blue">{b.code}</span>
                  <span class="text-slate-700">{b.name}</span>
                </label>
              {/each}
            </div>
          </div>
        {/if}

        <div>
          <label for="nu-email" class="block font-bold text-slate-700 mb-1">Email Resmi (Self-Domain Apotek)</label>
          <div class="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-mono text-xs text-slate-700 font-semibold flex items-center justify-between">
            <span>{ctrl.newUserForm.username.trim() ? `${ctrl.newUserForm.username.trim().toLowerCase()}@${ctrl.tenantForm.website ? ctrl.tenantForm.website.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] : "hafidzfarma.com"}` : "username@hafidzfarma.com"}</span>
            <span class="text-[10px] text-blue-600 font-sans font-bold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">Otomatis</span>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (ctrl.isAddUserModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => ctrl.handleCreateUserSubmit()}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            Tambahkan Pengguna
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
