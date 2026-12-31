<script lang="ts">
  import Select from "$lib/components/ui/Select.svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { ConsolePlan } from "../types";

  const billingCycleOptions = [
    { value: "MONTHLY", label: "MONTHLY" },
    { value: "ANNUAL", label: "ANNUAL" },
    { value: "TRIAL", label: "TRIAL" }
  ];

  const pricingModelOptions = [
    { value: "FLAT", label: "Flat Paket" },
    { value: "PER_BRANCH", label: "Per Cabang" }
  ];

  interface Props {
    open: boolean;
    editPlan: ConsolePlan | null;
    onClose: () => void;
    onSuccess: () => void;
  }

  let { open, editPlan, onClose, onSuccess }: Props = $props();

  let code = $state("");
  let name = $state("");
  let billingCycle = $state("MONTHLY");
  let pricingModel = $state("FLAT");
  let price = $state(250000);
  let minBranches = $state(1);
  let maxBranches = $state(1);
  let maxUsers = $state(3);
  let userQuotaPerBranch = $state(0);
  let trialDays = $state(0);
  let isActive = $state(true);
  let isSaving = $state(false);

  $effect(() => {
    if (open) {
      if (editPlan) {
        code = editPlan.code;
        name = editPlan.name;
        billingCycle = editPlan.billingCycle;
        pricingModel = String(editPlan.pricingModel || "FLAT");
        price = Number(editPlan.price || 0);
        minBranches = Number(editPlan.minBranches ?? 1);
        maxBranches = editPlan.maxBranches;
        maxUsers = editPlan.maxUsers ?? 3;
        userQuotaPerBranch = editPlan.userQuotaPerBranch ?? 0;
        trialDays = editPlan.trialDays;
        isActive = true;
      } else {
        code = "";
        name = "";
        billingCycle = "MONTHLY";
        pricingModel = "FLAT";
        price = 250000;
        minBranches = 1;
        maxBranches = 1;
        maxUsers = 3;
        userQuotaPerBranch = 0;
        trialDays = 0;
        isActive = true;
      }
    }
  });

  async function handleSubmit(e: Event) {
    e.preventDefault();
    isSaving = true;
    try {
      const res = editPlan
        ? await api.console.updatePlan(editPlan.id, {
            name,
            pricingModel,
            price: Number(price),
            minBranches: Number(minBranches),
            maxBranches: Number(maxBranches),
            maxUsers: Number(maxUsers),
            userQuotaPerBranch: Number(userQuotaPerBranch),
            trialDays: Number(trialDays),
            isActive
          })
        : await api.console.createPlan({
            code,
            name,
            billingCycle,
            pricingModel,
            price: Number(price),
            minBranches: Number(minBranches),
            maxBranches: Number(maxBranches),
            maxUsers: Number(maxUsers),
            userQuotaPerBranch: Number(userQuotaPerBranch),
            trialDays: Number(trialDays)
          });

      if (res?.success) {
        alertStore.success("Paket Disimpan", `Paket ${name} berhasil diperbarui.`);
        onSuccess();
        onClose();
      } else {
        alertStore.danger("Gagal menyimpan paket", res?.error || "Periksa kembali input Anda.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menyimpan paket", err?.message || "Terjadi kesalahan");
    } finally {
      isSaving = false;
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2.5 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden max-h-[90vh] overflow-y-auto">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2">
        <h3 class="text-sm font-bold text-slate-900 truncate">
          {editPlan ? `Edit Paket: ${editPlan.name}` : "Tambah Paket Baru"}
        </h3>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm shrink-0">✕</button>
      </div>

      <form onsubmit={handleSubmit} class="p-4 sm:p-5 space-y-3 text-xs">
        {#if !editPlan}
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-code">Kode Paket</label>
            <input id="p-code" required bind:value={code} placeholder="PRO_MONTHLY" class="w-full px-3 py-2 rounded-lg border border-slate-200 uppercase font-mono" />
          </div>
        {/if}

        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="p-name">Nama Paket</label>
          <input id="p-name" required bind:value={name} placeholder="Pro (Per Cabang)" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-cycle">Siklus</label>
            <Select
              id="p-cycle"
              variant="white"
              disabled={Boolean(editPlan)}
              bind:value={billingCycle}
              options={billingCycleOptions}
            />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-model">Model Tarif</label>
            <Select
              id="p-model"
              variant="white"
              bind:value={pricingModel}
              options={pricingModelOptions}
            />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-price">
              {pricingModel === "PER_BRANCH" ? "Harga/Cabang (Rp)" : "Harga (Rp)"}
            </label>
            <input id="p-price" type="number" min="0" required bind:value={price} class="w-full px-2.5 py-2 rounded-lg border border-slate-200" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-minbranch">Min. Cabang</label>
            <input id="p-minbranch" type="number" min="1" max="100" required bind:value={minBranches} class="w-full px-2.5 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-branch">Maks. Cabang (0=∞)</label>
            <input id="p-branch" type="number" min="0" max="500" required bind:value={maxBranches} class="w-full px-2.5 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-users">Maks. User (0=∞)</label>
            <input id="p-users" type="number" min="0" max="5000" required bind:value={maxUsers} class="w-full px-2.5 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="p-upb">User/Cabang</label>
            <input id="p-upb" type="number" min="0" max="100" required bind:value={userQuotaPerBranch} class="w-full px-2.5 py-2 rounded-lg border border-slate-200" />
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="p-trial">Masa Trial (Hari)</label>
          <input id="p-trial" type="number" min="0" bind:value={trialDays} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
        </div>

        <div class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={onClose} class="px-3.5 sm:px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Batal</button>
          <button type="submit" disabled={isSaving} class="px-3.5 sm:px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60">
            {#if isSaving}
              Menyimpan...
            {:else}
              <span class="sm:hidden">Simpan</span>
              <span class="hidden sm:inline">Simpan Paket</span>
            {/if}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
