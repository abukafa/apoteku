<script lang="ts">
  import { Building2, Clock } from "lucide-svelte";
  import type { SupplierState } from "../supplierController.svelte";
    import { CircleRupiahSign } from "$lib/components/icons";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

<div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
  <button
    type="button"
    onclick={() => (ctrl.activeTab = "semua")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'semua' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <Building2 class="w-4 h-4" />
      <span>Direktori PBF</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'semua' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
        {ctrl.suppliers.length}
      </span>
    </div>
    {#if ctrl.activeTab === "semua"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => (ctrl.activeTab = "hutang")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'hutang' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <CircleRupiahSign class="w-4 h-4" />
      <span>Hutang Dagang</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'hutang' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
        {ctrl.pbfDebts.length}
      </span>
    </div>
    {#if ctrl.activeTab === "hutang"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => (ctrl.activeTab = "riwayat")}
    class="pb-3 px-3 transition-colors relative whitespace-nowrap {ctrl.activeTab === 'riwayat' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    <div class="flex items-center gap-2">
      <Clock class="w-4 h-4" />
      <span>Pembayaran</span>
      <span class="px-2 py-0.5 rounded-full text-[10px] {ctrl.activeTab === 'riwayat' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-600'}">
        {ctrl.debtPayments.length}
      </span>
    </div>
    {#if ctrl.activeTab === "riwayat"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>
</div>
