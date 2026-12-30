<script lang="ts">
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

<div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold">
  <button
    type="button"
    onclick={() => (ctrl.activeTab = "semua")}
    class="pb-3 px-3 transition-colors relative {ctrl.activeTab === 'semua' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    Pelanggan<span class="ml-2">{ctrl.customers.length}</span>
    {#if ctrl.activeTab === "semua"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>

  <button
    type="button"
    onclick={() => (ctrl.activeTab = "piutang")}
    class="pb-3 px-3 transition-colors relative {ctrl.activeTab === 'piutang' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
  >
    Piutang & Bon<span class="ml-2">{ctrl.debtCustomers.length}</span>
    {#if ctrl.activeTab === "piutang"}
      <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
    {/if}
  </button>
</div>
