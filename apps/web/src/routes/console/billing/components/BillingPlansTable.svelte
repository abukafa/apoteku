<script lang="ts">
  import { Edit3, Plus } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { applyTableSort, paginateSlice } from "../../utils/tableHelpers";
  import type { ConsolePlan } from "../../types";

  interface Props {
    plans: ConsolePlan[];
    onAddPlan: () => void;
    onEditPlan: (plan: ConsolePlan) => void;
  }

  let { plans, onAddPlan, onEditPlan }: Props = $props();

  let sortKey = $state("");
  let sortDir = $state<SortDirection>(null);
  let page = $state(1);
  let pageSize = $state(10);

  const sortedPlans = $derived(
    applyTableSort(
      plans,
      sortKey,
      sortDir,
      (p, key) => {
        if (key === "name") return p.name;
        if (key === "billingCycle") return p.billingCycle;
        if (key === "price") return Number(p.price || 0);
        if (key === "maxBranches") return p.maxBranches;
        return p.code;
      },
      (key) => (key === "price" ? "currency" : key === "maxBranches" ? "number" : "string")
    )
  );
  const pagedPlans = $derived(paginateSlice(sortedPlans, page, pageSize));

  function handleSort(s: SortState) {
    sortKey = s.key;
    sortDir = s.direction;
    page = 1;
  }
</script>

<DataTable
  title="Daftar Paket Subscription"
  subtitle="Harga, siklus, dan batas kuota paket"
  showSearch={false}
  totalCount={sortedPlans.length}
  currentPage={pagedPlans.safePage}
  totalPages={pagedPlans.totalPages}
  {pageSize}
  pageSizeOptions={[10, 25]}
  onPageChange={(p) => (page = p)}
  onPageSizeChange={(s) => {
    pageSize = s;
    page = 1;
  }}
  emptyText="Belum ada paket langganan."
>
  {#snippet actions()}
    <button
      type="button"
      onclick={onAddPlan}
      class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold"
    >
      <Plus class="w-3.5 h-3.5" />
      <span class="sm:hidden">Tambah</span>
      <span class="hidden sm:inline">Tambah Paket</span>
    </button>
  {/snippet}

  {#snippet header()}
    <SortableTh key="code" label="Kode" class="hidden md:table-cell" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="name" label="Paket" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="billingCycle" label="Siklus" class="hidden sm:table-cell" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="price" label="Harga" align="right" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <SortableTh key="maxBranches" label="Kuota" align="center" class="hidden lg:table-cell" {sortKey} sortDirection={sortDir} onsort={handleSort} />
    <th class="py-3 px-3 sm:px-4 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each pagedPlans.paged as p (p.id)}
      <tr class="hover:bg-slate-50/70 text-xs">
        <td class="hidden md:table-cell py-3 px-4 font-mono text-[11px] font-semibold text-slate-700">{p.code}</td>
        <td class="py-3 px-3 max-w-[160px] sm:max-w-none">
          <div class="font-semibold text-slate-900 truncate">{p.name}</div>
          <div class="sm:hidden text-[10px] text-slate-500 truncate">
            {p.billingCycle} • {p.maxBranches <= 0 ? "∞ Cbg" : `${p.maxBranches} Cbg`}
          </div>
        </td>
        <td class="hidden sm:table-cell py-3 px-3 text-slate-600">{p.billingCycle}</td>
        <td class="py-3 px-2 sm:px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
          {formatRupiah(Number(p.price || 0))}<span class="text-[10px] sm:text-xs font-normal text-slate-500">{p.pricingModel === "PER_BRANCH" ? "/cbg" : ""}</span>
        </td>
        <td class="hidden lg:table-cell py-3 px-3 text-center text-slate-700">
          <div>{p.maxBranches <= 0 ? "Unlimited Cabang" : `${p.maxBranches} Cabang`}</div>
          <div class="text-[10px] text-slate-500">
            {(p.userQuotaPerBranch || 0) > 0 ? `${p.userQuotaPerBranch} User/Cabang` : `Maks. ${p.maxUsers || 3} User`}
          </div>
        </td>
        <td class="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
          <button
            type="button"
            onclick={() => onEditPlan(p)}
            class="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[10px] sm:text-[11px]"
          >
            <Edit3 class="w-3 h-3" />
            <span>Edit</span>
          </button>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
