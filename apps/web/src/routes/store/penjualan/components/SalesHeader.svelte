<script lang="ts">
  import { ShoppingCart, Store, ArrowUpRight, Download } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { SalesState } from "../salesController.svelte";

  let { sales }: { sales: SalesState } = $props();
</script>

<PageHeader
  title="Riwayat Penjualan"
  subtitle="Monitoring transaksi kasir POS dan penjualan."
  icon={ShoppingCart}
  breadcrumbs={[{ label: "Penjualan" }]}
>
  {#snippet actions()}
    <div class="grid grid-rows-2 sm:justify-items-end gap-2">
      <div class="flex justify-end gap-2">
        <button
          type="button"
          onclick={() => alertStore.toast("Mengunduh rekapan data penjualan format CSV / Excel...", "info", "Ekspor Data")}
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs cursor-pointer"
        >
          <Download class="w-4 h-4 text-slate-500" />
          <span class="hidden sm:inline">Ekspor CSV</span>
        </button>

        <!-- CTA BUTTON MENUJU KASIR POS STANDALONE FULLSCREEN -->
        <a
          href="/store/pos"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg active:scale-95 group"
        >
          <Store class="w-4 h-4 transition-transform group-hover:scale-110" />
          <span>Buka Kasir POS</span>
          <ArrowUpRight class="w-4 h-4 opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
        </a>
      </div>

      <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
      {#if sales.canSelectBranch}
        <div class="w-56">
          <Select
            value={sales.selectedBranchId}
            onchange={(val) => {
              sales.selectedBranchId = val;
              const br = sales.branches.find((b) => b.id === val);
              authStore.setPreferredBranch(val, br?.name);
              sales.currentPage = 1;
              sales.loadSalesData(val);
            }}
            options={[
              { value: "ALL", label: "Semua Cabang Apotek" },
              ...sales.branches.map((b) => ({ value: b.id, label: b.name }))
            ]}
          />
        </div>
      {:else}
        <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
          <Store class="w-3.5 h-3.5 text-brand-blue" />
          <span>{authStore.user?.branchName || sales.branches.find((b) => b.id === sales.selectedBranchId)?.name || (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")}</span>
        </div>
      {/if}
    </div>
  {/snippet}
</PageHeader>
