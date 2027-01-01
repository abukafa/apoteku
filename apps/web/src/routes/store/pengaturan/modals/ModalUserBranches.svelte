<script lang="ts">
  import { Building2, X } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

{#if ctrl.isUserBranchesModalOpen && ctrl.selectedUserForBranches}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isUserBranchesModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Building2 class="w-4 h-4 text-brand-blue" />
          <span>Atur Cabang: {ctrl.selectedUserForBranches.fullName}</span>
        </div>
        <button onclick={() => (ctrl.isUserBranchesModalOpen = false)} class="text-slate-400 hover:text-slate-600">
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
          <label class="block font-bold text-slate-700 mb-1.5" for="ub-mode">Mode Penugasan Cabang</label>
          <Select
            id="ub-mode"
            bind:value={ctrl.userBranchMode}
            options={[
              { value: "SINGLE", label: "Satu Cabang (Terkunci 1 Outlet)" },
              { value: "MULTI", label: "Beberapa Cabang Tertentu (Pilih saat Login)" },
              { value: "ALL", label: "🌐 Semua Cabang (ALL / Bebas Switch)" }
            ]}
          />
        </div>

        {#if ctrl.userBranchMode === "SINGLE"}
          <div>
            <label class="block font-bold text-slate-700 mb-1" for="ub-single">Pilih Cabang</label>
            <Select
              id="ub-single"
              bind:value={ctrl.userSingleBranchId}
              options={ctrl.branches.map((b: any) => ({
                value: b.id,
                label: `${b.code} - ${b.name}`
              }))}
            />
          </div>
        {:else if ctrl.userBranchMode === "MULTI"}
          <div class="space-y-2">
            <div class="font-bold text-slate-700">Pilih Cabang Penugasan (Minimal 2)</div>
            <div class="max-h-44 overflow-y-auto space-y-1.5 border border-slate-200 rounded-xl p-2.5 bg-slate-50">
              {#each ctrl.branches as b (b.id)}
                <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ctrl.userAllowedBranchIds.includes(b.id)}
                    onchange={() => ctrl.toggleUserAllowedBranch(b.id, false)}
                    class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
                  />
                  <span class="font-mono font-bold text-brand-blue">{b.code}</span>
                  <span class="text-slate-700 font-medium">{b.name}</span>
                </label>
              {/each}
            </div>
            {#if ctrl.userAllowedBranchIds.length >= 2}
              <div>
                <label class="block font-bold text-slate-700 mb-1" for="ub-default">Cabang Utama (Default)</label>
                <Select
                  id="ub-default"
                  bind:value={ctrl.userSingleBranchId}
                  options={ctrl.branches
                    .filter((b: any) => ctrl.userAllowedBranchIds.includes(b.id))
                    .map((b: any) => ({ value: b.id, label: `${b.code} - ${b.name}` }))}
                />
              </div>
            {/if}
            <p class="text-[11px] text-slate-500">
              Saat login, karyawan hanya dapat memilih salah satu dari cabang yang dicentang dan terkunci di cabang tersebut selama sesi berjalan.
            </p>
          </div>
        {:else}
          <p class="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            Mode <strong>Semua Cabang (ALL)</strong> mengizinkan user berpindah cabang secara bebas di seluruh halaman operasional &amp; analitik.
          </p>
        {/if}

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (ctrl.isUserBranchesModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={ctrl.isSavingUserBranches}
            onclick={() => ctrl.handleSaveUserBranches()}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 disabled:opacity-50 text-white font-bold cursor-pointer"
          >
            {ctrl.isSavingUserBranches ? "Menyimpan..." : "Simpan Penugasan"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
