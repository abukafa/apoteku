<script lang="ts">
  import { Download, Plus } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { applyTableSort } from "../utils/tableHelpers";
  import type { ConsolePlan, ConsoleTenantRow } from "../types";

  interface Props {
    tenants: ConsoleTenantRow[];
    plans: ConsolePlan[];
    total: number;
    page: number;
    totalPages: number;
    searchQuery: string;
    selectedPlan: string;
    selectedStatus: string;
    isSuperAdmin: boolean;
    impersonatingTenantId: string | null;
    onFilterChange: () => void;
    onPageChange: (nextPage: number) => void;
    onEnterStore: (tenant: ConsoleTenantRow) => void;
    onManageTenant: (tenant: ConsoleTenantRow) => void;
    onOpenBilling: (tenant: ConsoleTenantRow) => void;
    onAddTenant: () => void;
    onExportLogs: () => void;
  }

  let {
    tenants,
    plans,
    total,
    page = $bindable(1),
    totalPages,
    searchQuery = $bindable(""),
    selectedPlan = $bindable("ALL"),
    selectedStatus = $bindable("ALL"),
    isSuperAdmin,
    impersonatingTenantId,
    onFilterChange,
    onPageChange,
    onEnterStore,
    onManageTenant,
    onOpenBilling,
    onAddTenant,
    onExportLogs
  }: Props = $props();

  let sortKey = $state("");
  let sortDirection = $state<SortDirection>(null);

  const sortedTenants = $derived(
    applyTableSort(
      tenants,
      sortKey,
      sortDirection,
      (t, key) => {
        if (key === "subdomain") return t.displaySubdomain;
        if (key === "planName") return t.planName || "Basic Monthly";
        if (key === "branchCount") return t.branchCount || 1;
        if (key === "status") return t.badge.label;
        return t.name;
      },
      (key) => (key === "branchCount" ? "number" : "string")
    )
  );

  function handleSort(state: SortState) {
    sortKey = state.key;
    sortDirection = state.direction;
  }

  function badgeClasses(tone: string): string {
    switch (tone) {
      case "emerald":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "amber":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "rose":
        return "bg-rose-50 text-rose-700 border-rose-200";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  }
</script>

<DataTable
  title="Daftar Tenant & Aktivitas Terbaru"
  showSearch={true}
  searchPlaceholder="Cari apotek..."
  bind:searchValue={searchQuery}
  onSearchChange={onFilterChange}
  totalCount={total}
  bind:currentPage={page}
  {totalPages}
  pageSize={10}
  {onPageChange}
  emptyText="Tidak ada tenant yang sesuai dengan filter."
>
  {#snippet actions()}
    <div class="flex items-center gap-2">
      {#if isSuperAdmin}
        <button
          type="button"
          onclick={onAddTenant}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm transition-colors"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Tambah Tenant Baru</span>
        </button>
      {/if}
      <button
        type="button"
        onclick={onExportLogs}
        title="Export Logs (CSV)"
        aria-label="Export Logs"
        class="p-2 rounded-lg text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 shadow-sm transition-colors"
      >
        <Download class="w-4 h-4" />
      </button>
    </div>
  {/snippet}

  {#snippet filters()}
    <select
      bind:value={selectedPlan}
      onchange={onFilterChange}
      class="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-indigo-500"
    >
      <option value="ALL">Semua Paket</option>
      {#each plans as p}
        <option value={p.code}>{p.name}</option>
      {/each}
    </select>

    <select
      bind:value={selectedStatus}
      onchange={onFilterChange}
      class="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-indigo-500"
    >
      <option value="ALL">Semua Status</option>
      <option value="ACTIVE">Status Aktif</option>
      <option value="TRIAL">Trial</option>
      <option value="VERIFICATION_PENDING">Verifikasi QRIS</option>
      <option value="SUSPENDED">Disuspend</option>
    </select>
  {/snippet}

  {#snippet header()}
    <SortableTh key="name" label="Tenant (Apotek)" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="subdomain" label="Subdomain" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="planName" label="Paket" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="branchCount" label="Cabang" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="status" label="Status" {sortKey} {sortDirection} onsort={handleSort} />
    <th class="py-3 px-4 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Actions</th>
  {/snippet}

  {#snippet rows()}
    {#each sortedTenants as t (t.id)}
      <tr class="hover:bg-slate-50/70 transition-colors text-xs">
        <td class="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
          {t.name}
        </td>
        <td class="py-3.5 px-3 text-slate-600 font-mono text-[11px] whitespace-nowrap">
          {t.displaySubdomain}
        </td>
        <td class="py-3.5 px-3 text-slate-700 whitespace-nowrap">
          {t.planName || "Basic Monthly"}
        </td>
        <td class="py-3.5 px-3 text-slate-700 whitespace-nowrap">
          {t.branchCount || 1} Cabang
        </td>
        <td class="py-3.5 px-3 whitespace-nowrap">
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {badgeClasses(t.badge.tone)}">
            {t.badge.label}
          </span>
        </td>
        <td class="py-3.5 px-4 whitespace-nowrap">
          <div class="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={impersonatingTenantId === t.id}
              onclick={() => onEnterStore(t)}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white bg-gradient-to-r from-[#312E81] to-[#4F46E5] hover:from-[#3730A3] hover:to-[#6366F1] border border-amber-400/50 shadow-sm transition-all disabled:opacity-60"
            >
              <span>👁️</span>
              <span>
                {impersonatingTenantId === t.id
                  ? "Membuka..."
                  : isSuperAdmin
                    ? "Masuk Store (Support Mode)"
                    : "Masuk Store"}
              </span>
            </button>

            {#if isSuperAdmin}
              <button
                type="button"
                onclick={() => onManageTenant(t)}
                class="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-colors"
              >
                Kelola
              </button>
            {/if}

            <button
              type="button"
              onclick={() => onOpenBilling(t)}
              class="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-colors"
            >
              Billing
            </button>
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
