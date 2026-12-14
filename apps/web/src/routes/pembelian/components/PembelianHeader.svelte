<script lang="ts">
  import { ShoppingBag, Plus, FileText, Store, Banknote } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";

  let {
    branches = [],
    selectedBranchId = $bindable("1"),
    canCreatePO = false,
    canReceiveInvoice = false,
    onOpenAddSp,
    onOpenDirectPurchase,
    onOpenInputInvoice
  }: {
    branches: any[];
    selectedBranchId: string;
    canCreatePO?: boolean;
    canReceiveInvoice?: boolean;
    onOpenAddSp: () => void;
    onOpenDirectPurchase: () => void;
    onOpenInputInvoice: () => void;
  } = $props();
</script>

<PageHeader
  title="Riwayat Pembelian"
  subtitle="SP, PBF, dan konsinyasi."
  icon={ShoppingBag}
  breadcrumbs={[{ label: "Pembelian" }]}
>
  {#snippet actions()}
    <div class="grid grid-rows-2 sm:justify-items-end gap-2">
      <div class="flex sm:justify-end gap-2">
        {#if canCreatePO}
          <button
            type="button"
            onclick={onOpenAddSp}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <FileText class="w-4 h-4 text-brand-blue" />
            <span>Buat Pesanan (SP)</span>
          </button>
        {/if}

        {#if canReceiveInvoice}
          <button
            type="button"
            onclick={onOpenDirectPurchase}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Banknote class="w-4 h-4" />
            <span>Pembelian Langsung</span>
          </button>

          <button
            type="button"
            onclick={onOpenInputInvoice}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
          >
            <Plus class="w-4 h-4" />
            <span>Faktur Masuk PBF</span>
          </button>
        {/if}
      </div>
    
      <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
      {#if authStore.canSelectBranch}
        <div class="w-56">
          <Select
            value={selectedBranchId}
            onchange={(val) => {
              selectedBranchId = val;
              const br = branches.find((b) => b.id === val);
              authStore.setPreferredBranch(val, br?.name);
            }}
            options={[
              { value: "ALL", label: "Semua Cabang Apotek" },
              ...branches.map((b) => ({ value: b.id, label: b.name }))
            ]}
          />
        </div>
      {:else}
        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
          <Store class="w-3.5 h-3.5 text-brand-blue" />
          <span>{authStore.user?.branchName || branches.find((b) => b.id === selectedBranchId)?.name || (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")}</span>
        </div>
      {/if}
    </div>
  {/snippet}
</PageHeader>
