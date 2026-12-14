<script lang="ts">
  import { Package, Plus, ScanBarcode, Store } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";

  let {
    branches = [],
    selectedBranchId = $bindable("1"),
    onOpenQrModal,
    onOpenAddProduct,
    onBranchChange
  }: {
    branches: any[];
    selectedBranchId: string;
    onOpenQrModal: () => void;
    onOpenAddProduct: () => void;
    onBranchChange: () => void;
  } = $props();
</script>

<PageHeader
  title="Stok Obat & Inventori"
  subtitle="Katalog obat, kartu stok, stok opname"
  icon={Package}
  breadcrumbs={[{ label: "Stok Obat" }]}
>
  {#snippet actions()}
    <div class="grid grid-rows-2 sm:justify-items-end gap-2">
      <div class="flex sm:justify-end gap-2">
        <button
          type="button"
          onclick={onOpenQrModal}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100/90 text-teal-800 text-xs font-bold transition-all shadow-xs cursor-pointer"
          title="Buka Scanner Barcode Cepat di HP atau Komputer"
        >
          <ScanBarcode class="w-4 h-4 text-teal-600" />
          <span>Stok Opname</span>
        </button>

        <button
          type="button"
          onclick={onOpenAddProduct}
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>Tambah Obat Baru</span>
        </button>
      </div>
      
      {#if authStore.canSelectBranch}
        <div class="w-56">
          <Select
            bind:value={selectedBranchId}
            icon={Store}
            variant="soft"
            size="sm"
            align="left"
            onchange={onBranchChange}
            options={branches.map((b) => ({
              value: b.id,
              label: `${b.name}`,
              sublabel: b.address
            }))}
          />
        </div>  
      {:else}
        <div class="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
          <Store class="w-3.5 h-3.5 text-brand-blue" />
          <span>{authStore.user?.branchName || branches.find((b) => b.id === selectedBranchId)?.name || (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")}</span>
        </div>
      {/if}
    </div>
  {/snippet}
</PageHeader>
