<script lang="ts">
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { ConsolePlan, ConsoleTenantRow } from "../types";

  interface Props {
    tenant: ConsoleTenantRow | null;
    plans: ConsolePlan[];
    onClose: () => void;
    onSuccess: () => void;
  }

  let { tenant, plans, onClose, onSuccess }: Props = $props();

  let name = $state("");
  let planCode = $state("BASIC_MONTHLY");
  let subscriptionStatus = $state("ACTIVE");
  let maxBranches = $state(1);
  let isActive = $state(true);
  let isSaving = $state(false);

  $effect(() => {
    if (tenant) {
      name = tenant.name;
      planCode = tenant.planCode || "BASIC_MONTHLY";
      subscriptionStatus = tenant.subscriptionStatus || "ACTIVE";
      maxBranches = tenant.maxBranches || 1;
      isActive = tenant.isActive;
    }
  });

  async function handleSave(e: Event) {
    e.preventDefault();
    if (!tenant) return;
    isSaving = true;
    try {
      const res = await api.console.updateTenant(tenant.id, {
        name,
        planCode,
        subscriptionStatus,
        maxBranches: Number(maxBranches),
        isActive
      });
      if (res?.success) {
        alertStore.success("Tenant Diperbarui", `Perubahan untuk ${name} telah disimpan.`);
        onSuccess();
        onClose();
      } else {
        alertStore.danger("Gagal menyimpan", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menyimpan", err?.message || "Terjadi kesalahan");
    } finally {
      isSaving = false;
    }
  }
</script>

{#if tenant}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-slate-900">Kelola Tenant</h3>
          <p class="text-[11px] text-slate-500 font-mono">{tenant.displaySubdomain}</p>
        </div>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm">✕</button>
      </div>
      <form onsubmit={handleSave} class="p-5 space-y-3 text-xs">
        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="m-name">Nama Apotek</label>
          <input id="m-name" required bind:value={name} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-plan">Paket</label>
            <select id="m-plan" bind:value={planCode} class="w-full px-3 py-2 rounded-lg border border-slate-200">
              {#each plans as p}
                <option value={p.code}>{p.name}</option>
              {/each}
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-status">Status Langganan</label>
            <select id="m-status" bind:value={subscriptionStatus} class="w-full px-3 py-2 rounded-lg border border-slate-200">
              <option value="ACTIVE">Aktif</option>
              <option value="TRIAL">Trial</option>
              <option value="VERIFICATION_PENDING">Verifikasi QRIS</option>
              <option value="PAST_DUE">Menunggak</option>
              <option value="SUSPENDED">Disuspend</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-branch">Kuota Maks. Cabang</label>
            <input id="m-branch" type="number" min="1" max="100" bind:value={maxBranches} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div class="flex items-end pb-2">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" bind:checked={isActive} class="rounded border-slate-300 text-indigo-600" />
              <span class="font-semibold text-slate-700">Tenant Aktif</span>
            </label>
          </div>
        </div>

        <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3 grid grid-cols-2 gap-3 text-[11px]">
          <div>
            <div class="text-slate-500">Tanggal Daftar Tenant</div>
            <div class="font-semibold text-slate-800 mt-0.5">
              {tenant.createdAt ? new Date(tenant.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-"}
            </div>
          </div>
          <div>
            <div class="text-slate-500">Masa Aktif (currentPeriodEnd)</div>
            <div class="font-semibold text-slate-800 mt-0.5">
              {#if tenant.billingCycle === "LIFETIME"}
                Seumur Hidup (Lifetime)
              {:else if tenant.currentPeriodEnd}
                {new Date(tenant.currentPeriodEnd).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
              {:else}
                Belum dijadwalkan
              {/if}
            </div>
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={onClose} class="px-4 py-2 rounded-lg border border-slate-200 text-slate-600">
            Batal
          </button>
          <button type="submit" disabled={isSaving} class="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60">
            {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
