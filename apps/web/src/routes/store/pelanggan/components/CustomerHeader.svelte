<script lang="ts">
  import { Users, Plus, CheckCircle2 } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

<PageHeader
  title="Pelanggan & Pasien"
  subtitle="Data member, pasien, dan piutang"
  icon={Users}
  breadcrumbs={[{ label: "Pelanggan" }]}
>
  {#snippet actions()}
    {#if ctrl.canManageCustomer}
      <button
        type="button"
        onclick={() => ctrl.openAddCustomerModal()}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
      >
        <Plus class="w-4 h-4" />
        <span>Tambah Pelanggan Baru</span>
      </button>
    {/if}
  {/snippet}
</PageHeader>

{#if ctrl.successMessage}
  <div class="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl flex items-center gap-2">
    <CheckCircle2 class="w-4 h-4 text-emerald-600" />
    <span>{ctrl.successMessage}</span>
  </div>
{/if}
