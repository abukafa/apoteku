<script lang="ts">
  import { Download, Plus } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { applyTableSort } from "../utils/tableHelpers";
  import { SUBSCRIPTION_STATUS_OPTIONS, type ConsolePlan, type ConsoleTenantRow } from "../types";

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

  const planFilterOptions = $derived([
    { value: "ALL", label: "Semua Paket" },
    ...plans.map((p) => ({ value: p.code, label: p.name }))
  ]);

  const statusFilterOptions = $derived([
    { value: "ALL", label: "Semua Status" },
    ...SUBSCRIPTION_STATUS_OPTIONS.filter((s) => s.value !== "PAST_DUE")
  ]);

  const sortedTenants = $derived(
    applyTableSort(
      tenants,
      sortKey,
      sortDirection,
      (t, key) => {
        if (key === "subdomain") return t.displaySubdomain;
        if (key === "planName") return t.planName || "Belum Ada Paket";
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

{#snippet superAdminActions()}
  <div class="flex items-center gap-2">
    <button
      type="button"
      onclick={onAddTenant}
      class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm transition-colors"
    >
      <Plus class="w-3.5 h-3.5" />
      <span class="sm:hidden">Tambah</span>
      <span class="hidden sm:inline">Tambah Tenant Baru</span>
    </button>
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

{#snippet superAdminFilters()}
  <div class="">
    <Select
      variant="white"
      bind:value={selectedPlan}
      options={planFilterOptions}
      ariaLabel="Filter Paket"
      onchange={() => onFilterChange()}
    />
  </div>
  <div class="">
    <Select
      variant="white"
      bind:value={selectedStatus}
      options={statusFilterOptions}
      ariaLabel="Filter Status"
      onchange={() => onFilterChange()}
    />
  </div>
{/snippet}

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
  actions={isSuperAdmin ? superAdminActions : undefined}
  filters={isSuperAdmin ? superAdminFilters : undefined}
>

  {#snippet header()}
    <SortableTh key="name" label="Tenant" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="subdomain" label="Subdomain" class="hidden md:table-cell" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="planName" label="Paket" class="hidden sm:table-cell" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="branchCount" label="Cabang" class="hidden lg:table-cell" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="status" label="Status" {sortKey} {sortDirection} onsort={handleSort} />
    <th class="py-3 px-3 sm:px-4 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each sortedTenants as t (t.id)}
      <tr class="hover:bg-slate-50/70 transition-colors text-xs">
        <td class="py-3 px-3 sm:px-4 max-w-[150px] sm:max-w-none">
          <div class="font-semibold text-slate-900 truncate">{t.name}</div>
          <div class="md:hidden text-[10px] text-slate-500 font-mono truncate">{t.displaySubdomain}</div>
          <div class="sm:hidden text-[10px] text-slate-500 truncate">{t.planName || "Belum Ada Paket"}</div>
        </td>
        <td class="hidden md:table-cell py-3.5 px-3 text-slate-600 font-mono text-[11px] whitespace-nowrap">
          {t.displaySubdomain}
        </td>
        <td class="hidden sm:table-cell py-3.5 px-3 text-slate-700 whitespace-nowrap">
          <div class="font-medium">{t.planName || "Belum Ada Paket"}</div>
          {#if t.effectivePricing}
            <div class="text-[10px] text-slate-500">
              {formatRupiah(t.effectivePricing.finalAmount)}
              {#if t.effectivePricing.discountAmount > 0}
                <span class="ml-1 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                  {t.voucherCode ? `${t.voucherCode} ` : ""}
                  {t.discountType === "PERCENT" ? `-${t.discountValue}%` : `-${formatRupiah(t.effectivePricing.discountAmount)}`}
                </span>
              {/if}
            </div>
          {/if}
        </td>
        <td class="hidden lg:table-cell py-3.5 px-3 text-slate-700 whitespace-nowrap">
          <div>{t.branchCount || 1} / {(t.maxBranches ?? 1) <= 0 ? "∞" : t.maxBranches} Cabang</div>
          {#if t.userQuota}
            <div class="text-[10px] text-slate-500">
              {t.userQuota.used}/{t.userQuota.isUnlimited ? "∞" : t.userQuota.max} User
            </div>
          {/if}
        </td>
        <td class="py-3 px-2 sm:px-3 whitespace-nowrap">
          <span class="inline-flex items-center px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold border {badgeClasses(t.badge.tone)}">
            {t.badge.label}
          </span>
        </td>
        <td class="py-3 px-3 sm:px-4 whitespace-nowrap">
          <div class="flex items-center justify-end gap-1 sm:gap-1.5">
            <button
              type="button"
              disabled={impersonatingTenantId === t.id}
              onclick={() => onEnterStore(t)}
              class="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-semibold text-white bg-gradient-to-r from-[#312E81] to-[#4F46E5] hover:from-[#3730A3] hover:to-[#6366F1] border border-amber-400/50 shadow-sm transition-all disabled:opacity-60"
            >
              <span class="sm:hidden">
                {impersonatingTenantId === t.id ? "..." : "Store"}
              </span>
              <span class="hidden sm:inline">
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
                class="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-colors"
              >
                Kelola
              </button>
            {/if}

            <button
              type="button"
              onclick={() => onOpenBilling(t)}
              class="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 transition-colors"
            >
              Billing
            </button>
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
