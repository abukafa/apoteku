<script lang="ts">
  import { Plus, Store } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { FinanceState } from "../financeController.svelte";
    import { CircleRupiahSign } from "$lib/components/icons";

  let { finance }: { finance: FinanceState } = $props();
</script>

<PageHeader
  title="Keuangan & Arus Kas"
  subtitle="Operasional harian, kasir, dan beban"
  icon={CircleRupiahSign}
  breadcrumbs={[{ label: "Keuangan" }]}
>
  {#snippet actions()}
    <div class="grid grid-rows-2 sm:justify-items-end gap-2">
      <div class="flex sm:justify-end gap-2">
        {#if finance.canManageCashflow}
          <button
            type="button"
            onclick={() => (finance.isAddExpenseModalOpen = true)}
            class="inline-flex items-center gap-1.5 pl-3.5 pr-4 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
          >
            <Plus class="w-4 h-4" />
            <span>Catat Mutasi Kas Kecil</span>
          </button>
        {/if}
      </div>

      <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
      {#if finance.canSelectBranch}
        <div class="w-52">
          <Select
            value={finance.selectedBranchId}
            onchange={(val) => {
              finance.selectedBranchId = val;
              const br = finance.branches.find((b) => b.id === val);
              authStore.setPreferredBranch(val, br?.name);
              finance.loadFinanceData(val);
            }}
            options={[
              { value: "ALL", label: "Semua Cabang Apotek" },
              ...finance.branches.map((b) => ({ value: b.id, label: b.name }))
            ]}
          />
        </div>
      {:else}
        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
          <Store class="w-3.5 h-3.5 text-brand-blue" />
          <span>{authStore.user?.branchName || finance.branches.find((b) => b.id === finance.selectedBranchId)?.name || (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")}</span>
        </div>
      {/if}
    </div>
  {/snippet}
</PageHeader>
