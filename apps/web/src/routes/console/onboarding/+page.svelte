<script lang="ts">
  import { onMount } from "svelte";
  import { CheckCircle2, Circle, UserPlus, Users } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { applyTableSort, paginateSlice } from "../utils/tableHelpers";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import ModalTambahTenant from "../modals/ModalTambahTenant.svelte";
  import type { ConsolePlan } from "../types";

  const isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");

  let isLoading = $state(true);
  let search = $state("");
  let summary = $state({
    totalTenants: 0,
    readyCount: 0,
    inProgressCount: 0,
    totalSubAccounts: 0
  });
  let tenants = $state<any[]>([]);
  let subAccounts = $state<any[]>([]);
  let plans = $state<ConsolePlan[]>([]);
  let showAddTenant = $state(false);

  // Sort & Pagination Table 1 (Onboarding)
  let tSortKey = $state("");
  let tSortDir = $state<SortDirection>(null);
  let tPage = $state(1);
  let tPageSize = $state(10);

  const sortedTenants = $derived(
    applyTableSort(
      tenants,
      tSortKey,
      tSortDir,
      (t, key) => (key === "progress" ? t.progress?.percent || 0 : t.name),
      (key) => (key === "progress" ? "number" : "string")
    )
  );
  const pagedTenants = $derived(paginateSlice(sortedTenants, tPage, tPageSize));

  // Sort & Pagination Table 2 (Sub-Accounts)
  let uSortKey = $state("");
  let uSortDir = $state<SortDirection>(null);
  let uPage = $state(1);
  let uPageSize = $state(10);

  const sortedUsers = $derived(
    applyTableSort(
      subAccounts,
      uSortKey,
      uSortDir,
      (u, key) => {
        if (key === "tenantName") return u.tenantName;
        if (key === "branchName") return u.branchName || "";
        if (key === "role") return u.role;
        if (key === "isActive") return u.isActive ? 1 : 0;
        return u.fullName;
      },
      (key) => (key === "isActive" ? "number" : "string")
    )
  );
  const pagedUsers = $derived(paginateSlice(sortedUsers, uPage, uPageSize));

  async function loadData() {
    isLoading = true;
    try {
      const [onbRes, tenantRes] = await Promise.all([
        api.console.getOnboarding(search.trim() || undefined),
        api.console.listTenants({ limit: 5 })
      ]);
      if (onbRes?.success && onbRes.data) {
        summary = onbRes.data.summary;
        tenants = onbRes.data.tenants || [];
        subAccounts = onbRes.data.subAccounts || [];
      }
      if (tenantRes?.success && tenantRes.data?.plans) {
        plans = tenantRes.data.plans;
      }
    } catch (err: any) {
      alertStore.danger("Gagal memuat onboarding", err?.message || "Terjadi kesalahan");
    } finally {
      isLoading = false;
    }
  }

  onMount(() => {
    void loadData();
  });
</script>

<div class="space-y-5">
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    <div class="min-w-0">
      <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight">
        Tenant Onboarding
      </h1>
      <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        Kesiapan Apotek dan sub-akun pengguna aktif
      </p>
    </div>

    {#if isSuperAdmin}
      <button
        type="button"
        onclick={() => (showAddTenant = true)}
        class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm self-start sm:self-auto"
      >
        <UserPlus class="w-4 h-4" />
        <span class="sm:hidden">Tambah Tenant</span>
        <span class="hidden sm:inline">Provisioning Tenant Baru</span>
      </button>
    {:else}
      <a
        href="/store/pengaturan?tab=pengguna"
        class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm self-start sm:self-auto"
      >
        <Users class="w-4 h-4" />
        <span class="sm:hidden">Kelola Staf</span>
        <span class="hidden sm:inline">Kelola Staf di Store</span>
      </a>
    {/if}
  </div>

  <!-- KPI SUMMARY -->
  {#if isSuperAdmin}
  <div class="grid grid-cols-3 gap-2 sm:gap-4">
    <div class="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-4 shadow-sm min-w-0">
      <div class="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Siap</span>
        <span class="hidden sm:inline">Siap Operasional (100%)</span>
      </div>
      <div class="text-base sm:text-2xl font-bold text-emerald-600 mt-0.5 sm:mt-1 truncate">
        {summary.readyCount} <span class="text-[11px] sm:text-xl font-bold hidden sm:inline">Tenant</span>
      </div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-4 shadow-sm min-w-0">
      <div class="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Proses</span>
        <span class="hidden sm:inline">Dalam Proses Onboarding</span>
      </div>
      <div class="text-base sm:text-2xl font-bold text-amber-600 mt-0.5 sm:mt-1 truncate">
        {summary.inProgressCount} <span class="text-[11px] sm:text-xl font-bold hidden sm:inline">Tenant</span>
      </div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-4 shadow-sm min-w-0">
      <div class="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Sub-Akun</span>
        <span class="hidden sm:inline">Total Sub-Akun Pengguna</span>
      </div>
      <div class="text-base sm:text-2xl font-bold text-slate-900 mt-0.5 sm:mt-1 truncate">
        {summary.totalSubAccounts} <span class="text-[11px] sm:text-xl font-bold hidden sm:inline">User</span>
      </div>
    </div>
  </div>
  {/if}

  <!-- ONBOARDING CHECKLIST TABLE -->
  <DataTable
    title="Progres Onboarding Tenant"
    showSearch={true}
    searchPlaceholder="Cari apotek atau subdomain..."
    bind:searchValue={search}
    onSearchChange={() => {
      tPage = 1;
      void loadData();
    }}
    {isLoading}
    totalCount={sortedTenants.length}
    currentPage={pagedTenants.safePage}
    totalPages={pagedTenants.totalPages}
    pageSize={tPageSize}
    pageSizeOptions={[10, 25, 50]}
    onPageChange={(p) => (tPage = p)}
    onPageSizeChange={(s) => {
      tPageSize = s;
      tPage = 1;
    }}
    emptyText="Tidak ada data tenant."
  >
    {#snippet header()}
      <SortableTh
        key="name"
        label="Tenant"
        sortKey={tSortKey}
        sortDirection={tSortDir}
        onsort={(s: SortState) => {
          tSortKey = s.key;
          tSortDir = s.direction;
          tPage = 1;
        }}
      />
      <th class="hidden md:table-cell py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">Subdomain</th>
      <th class="hidden md:table-cell py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">Owner</th>
      <th class="hidden md:table-cell py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">Cabang</th>
      <th class="hidden md:table-cell py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">Katalog</th>
      <th class="hidden md:table-cell py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">POS</th>
      <SortableTh
        key="progress"
        label="Progres"
        sortKey={tSortKey}
        sortDirection={tSortDir}
        onsort={(s: SortState) => {
          tSortKey = s.key;
          tSortDir = s.direction;
          tPage = 1;
        }}
      />
    {/snippet}

    {#snippet rows()}
      {#each pagedTenants.paged as t (t.id)}
        <tr class="hover:bg-slate-50/70 text-xs">
          <td class="py-3 px-3 sm:px-4 max-w-[180px] sm:max-w-none">
            <div class="font-semibold text-slate-900 truncate">{t.name}</div>
            <div class="text-[10px] sm:text-[11px] text-slate-500 font-mono truncate">{t.displaySubdomain}</div>
          </td>
          {#each [t.steps.hasSubdomain, t.steps.hasOwner, t.steps.hasBranch, t.steps.hasProducts, t.steps.hasSales] as done}
            <td class="hidden md:table-cell py-3 px-3 text-center">
              {#if done}
                <CheckCircle2 class="w-4 h-4 text-emerald-500 inline-block" />
              {:else}
                <Circle class="w-4 h-4 text-slate-300 inline-block" />
              {/if}
            </td>
          {/each}
          <td class="py-3 px-3 sm:px-4 min-w-[110px] sm:min-w-[140px]">
            <div class="flex items-center gap-2">
              <div class="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div class="h-full bg-indigo-600 rounded-full" style="width: {t.progress.percent}%"></div>
              </div>
              <span class="text-[11px] font-semibold text-slate-700 shrink-0">{t.progress.percent}%</span>
            </div>
          </td>
        </tr>
      {/each}
    {/snippet}
  </DataTable>

  <!-- SUB-ACCOUNTS TABLE -->
  <DataTable
    title="Daftar Sub-Akun Terbaru"
    showSearch={false}
    {isLoading}
    totalCount={sortedUsers.length}
    currentPage={pagedUsers.safePage}
    totalPages={pagedUsers.totalPages}
    pageSize={uPageSize}
    pageSizeOptions={[10, 25, 50]}
    onPageChange={(p) => (uPage = p)}
    onPageSizeChange={(s) => {
      uPageSize = s;
      uPage = 1;
    }}
    emptyText="Belum ada sub-akun."
  >
    {#snippet header()}
      <SortableTh
        key="fullName"
        label="Nama"
        sortKey={uSortKey}
        sortDirection={uSortDir}
        onsort={(s: SortState) => {
          uSortKey = s.key;
          uSortDir = s.direction;
          uPage = 1;
        }}
      />
      <th class="hidden md:table-cell py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Username / Email</th>
      <SortableTh
        key="tenantName"
        label="Tenant"
        class="hidden sm:table-cell"
        sortKey={uSortKey}
        sortDirection={uSortDir}
        onsort={(s: SortState) => {
          uSortKey = s.key;
          uSortDir = s.direction;
          uPage = 1;
        }}
      />
      <SortableTh
        key="branchName"
        label="Cabang"
        class="hidden lg:table-cell"
        sortKey={uSortKey}
        sortDirection={uSortDir}
        onsort={(s: SortState) => {
          uSortKey = s.key;
          uSortDir = s.direction;
          uPage = 1;
        }}
      />
      <SortableTh
        key="role"
        label="Role"
        sortKey={uSortKey}
        sortDirection={uSortDir}
        onsort={(s: SortState) => {
          uSortKey = s.key;
          uSortDir = s.direction;
          uPage = 1;
        }}
      />
      <SortableTh
        key="isActive"
        label="Status"
        align="right"
        sortKey={uSortKey}
        sortDirection={uSortDir}
        onsort={(s: SortState) => {
          uSortKey = s.key;
          uSortDir = s.direction;
          uPage = 1;
        }}
      />
    {/snippet}

    {#snippet rows()}
      {#each pagedUsers.paged as u (u.id)}
        <tr class="hover:bg-slate-50/70 text-xs">
          <td class="py-3 px-3 sm:px-4 max-w-[160px] sm:max-w-none">
            <div class="font-semibold text-slate-900 truncate">{u.fullName}</div>
            <div class="sm:hidden text-[10px] text-slate-500 truncate">{u.username} • {u.tenantName}</div>
          </td>
          <td class="hidden md:table-cell py-3 px-3 text-slate-600">{u.username} • {u.email || "-"}</td>
          <td class="hidden sm:table-cell py-3 px-3 text-slate-700">{u.tenantName}</td>
          <td class="hidden lg:table-cell py-3 px-3 text-slate-600">{u.branchName || "Semua Cabang"}</td>
          <td class="py-3 px-2 sm:px-3 whitespace-nowrap">
            <span class="px-1.5 sm:px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px] border border-indigo-200">
              {u.role}
            </span>
          </td>
          <td class="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold {u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">
              {u.isActive ? "Aktif" : "Off"}
            </span>
          </td>
        </tr>
      {/each}
    {/snippet}
  </DataTable>
</div>

<ModalTambahTenant
  open={showAddTenant}
  {plans}
  onClose={() => (showAddTenant = false)}
  onSuccess={() => void loadData()}
/>
