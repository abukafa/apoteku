<script lang="ts">
  import { RotateCcw, Plus, Clock, Store } from "lucide-svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

<PageHeader
  title="Retur Transaksi"
  subtitle="Retur konsumen kasir dan klaim distributor PBF"
  icon={RotateCcw}
  breadcrumbs={[{ label: "Retur" }]}
>
  {#snippet actions()}
    <div class="grid grid-rows-2 sm:justify-items-end gap-2">
      <div class="flex sm:justify-end gap-2">
        <!-- Shift Status Indicator (Live dari API) -->
        {#if ctrl.activeShift}
          <div
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold"
            title="Status Shift Kasir Aktif"
          >
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Shift #{ctrl.activeShift.shiftNumber} Buka</span>
          </div>
        {:else if ctrl.selectedBranchId !== "ALL"}
          <div
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold"
            title="Kasir belum membuka shift"
          >
            <Clock class="w-3.5 h-3.5 text-amber-600" />
            <span>Shift Kasir Tutup</span>
          </div>
        {/if}

        {#if (ctrl.activeTab === "penjualan" && ctrl.canCustomerReturn) || (ctrl.activeTab === "pembelian" && ctrl.canSupplierReturn)}
          <button
            type="button"
            onclick={() => {
              if (ctrl.activeTab === "penjualan") {
                ctrl.isCustomerExchangeModalOpen = true;
              } else {
                ctrl.openAddReturModal("PEMBELIAN");
              }
            }}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm"
          >
            <Plus class="w-4 h-4" />
            <span>{ctrl.activeTab === "pembelian" ? "Input Retur ke PBF" : "Input Retur & Tukar Barang"}</span>
          </button>
        {/if}
      </div>

      <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
      {#if authStore.canSelectBranch}
        <div class="w-56">
          <Select
            value={ctrl.selectedBranchId}
            onchange={(val) => ctrl.handleBranchChange(val)}
            options={[
              { value: "ALL", label: "Semua Cabang Apotek" },
              ...ctrl.branches.map((b) => ({ value: b.id, label: b.name }))
            ]}
          />
        </div>
      {:else}
        <div
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs"
          title="Cabang Penugasan"
        >
          <Store class="w-3.5 h-3.5 text-brand-blue" />
          <span>
            {authStore.user?.branchName ||
              ctrl.branches.find((b) => b.id === ctrl.selectedBranchId)?.name ||
              tenantStore.current.name ||
              "Apotek Hafidz Farma"}
          </span>
        </div>
      {/if}
    </div>
  {/snippet}
</PageHeader>
