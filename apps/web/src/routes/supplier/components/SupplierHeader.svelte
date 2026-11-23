<script lang="ts">
  import { Building2, Plus, CheckCircle2, AlertCircle, X } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import type { SupplierState } from "../supplierController.svelte";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

<PageHeader
  title="Supplier & Distributor PBF"
  subtitle="Pedagang besar farmasi dan hutang dagang"
  icon={Building2}
  breadcrumbs={[{ label: "Supplier & PBF" }]}
>
  {#snippet actions()}
    {#if ctrl.canManageSupplier}
      <button
        type="button"
        onclick={() => ctrl.openAddSupplierModal()}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm"
      >
        <Plus class="w-4 h-4" />
        <span>Tambah PBF Baru</span>
      </button>
    {/if}
  {/snippet}
</PageHeader>

{#if ctrl.supplierFeedback}
  <div
    class="p-4 rounded-xl text-xs font-semibold flex items-center justify-between border animate-in fade-in duration-200 {ctrl.supplierFeedback.type === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : 'bg-rose-50 border-rose-200 text-rose-800'}"
  >
    <div class="flex items-center gap-2">
      {#if ctrl.supplierFeedback.type === "success"}
        <CheckCircle2 class="w-4 h-4 text-emerald-600" />
      {:else}
        <AlertCircle class="w-4 h-4 text-rose-600" />
      {/if}
      <span>{ctrl.supplierFeedback.message}</span>
    </div>
    <button
      type="button"
      onclick={() => (ctrl.supplierFeedback = null)}
      class="text-slate-400 hover:text-slate-600"
    >
      <X class="w-4 h-4" />
    </button>
  </div>
{/if}
