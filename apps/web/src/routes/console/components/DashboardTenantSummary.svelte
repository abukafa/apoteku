<script lang="ts">
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { applyTableSort, paginateSlice } from "../utils/tableHelpers";
  import type { ConsoleTenantRow } from "../types";

  interface Props {
    tenants: ConsoleTenantRow[];
    total: number;
    isSuperAdmin: boolean;
  }

  let { tenants, total, isSuperAdmin }: Props = $props();

  let sortKey = $state("");
  let sortDirection = $state<SortDirection>(null);
  let currentPage = $state(1);
  let pageSize = $state(5);

  const sortedTenants = $derived(
    applyTableSort(
      tenants,
      sortKey,
      sortDirection,
      (t, key) => {
        if (key === "branchCount") return t.branchCount || 0;
        if (key === "userCount") return t.userCount || 0;
        if (key === "status") return t.badge.label;
        return t.name;
      },
      (key) => (key === "branchCount" || key === "userCount" ? "number" : "string")
    )
  );

  const pagedResult = $derived(paginateSlice(sortedTenants, currentPage, pageSize));

  function handleSort(state: SortState) {
    sortKey = state.key;
    sortDirection = state.direction;
    currentPage = 1;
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
  title="Ringkasan Tenant"
  subtitle="Cabang, user, dan status langganan"
  showSearch={false}
  totalCount={sortedTenants.length}
  currentPage={pagedResult.safePage}
  totalPages={pagedResult.totalPages}
  {pageSize}
  pageSizeOptions={[5, 10, 25]}
  onPageChange={(p) => (currentPage = p)}
  onPageSizeChange={(s) => {
    pageSize = s;
    currentPage = 1;
  }}
  emptyText="Belum ada data tenant terdaftar."
>
  {#snippet actions()}
    <a
      href="/console/tenants"
      class="px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors shrink-0"
    >
      <span class="sm:hidden">{isSuperAdmin ? `Semua (${total})` : "Detail"}</span>
      <span class="hidden sm:inline">{isSuperAdmin ? `Kelola Semua (${total}) →` : "Detail Tenant →"}</span>
    </a>
  {/snippet}

  {#snippet header()}
    <SortableTh key="name" label="Tenant" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="branchCount" label="Cabang" align="center" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="userCount" label="User" align="center" class="hidden sm:table-cell" {sortKey} {sortDirection} onsort={handleSort} />
    <SortableTh key="status" label="Status" align="right" {sortKey} {sortDirection} onsort={handleSort} />
  {/snippet}

  {#snippet rows()}
    {#each pagedResult.paged as t (t.id)}
      <tr class="hover:bg-slate-50/70 transition-colors text-xs">
        <td class="py-3 px-3 sm:px-4 max-w-[160px] sm:max-w-none">
          <div class="font-semibold text-slate-900 truncate">{t.name}</div>
          <div class="text-[10px] sm:text-[11px] text-slate-500 font-mono truncate">{t.displaySubdomain}</div>
        </td>
        <td class="py-3 px-2 sm:px-3 text-center font-medium text-slate-700 whitespace-nowrap">
          <div>{t.branchCount || 0} <span class="hidden sm:inline">Cabang</span></div>
          <div class="sm:hidden text-[10px] text-slate-400">{t.userCount || 0} user</div>
        </td>
        <td class="hidden sm:table-cell py-3 px-3 text-center font-medium text-slate-700 whitespace-nowrap">
          {t.userCount || 0} User
        </td>
        <td class="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
          <span class="inline-flex items-center px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold border {badgeClasses(t.badge.tone)}">
            {t.badge.label}
          </span>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
