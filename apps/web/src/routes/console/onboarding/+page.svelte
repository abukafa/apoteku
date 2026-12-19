<script lang="ts">
  import { onMount } from "svelte";
  import { CheckCircle2, Circle, UserPlus, Users } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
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
    <div>
      <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
        Sub-Accounts & Onboarding
      </h1>
      <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
        Pelacakan kesiapan operasional tenant dan daftar sub-akun pengguna aktif
      </p>
    </div>

    {#if isSuperAdmin}
      <button
        type="button"
        onclick={() => (showAddTenant = true)}
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm"
      >
        <UserPlus class="w-4 h-4" />
        <span>Provisioning Tenant Baru</span>
      </button>
    {:else}
      <a
        href="/store/pengaturan?tab=pengguna"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm"
      >
        <Users class="w-4 h-4" />
        <span>Kelola Staf di Store</span>
      </a>
    {/if}
  </div>

  <!-- KPI SUMMARY -->
  <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
    <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm">
      <div class="text-xs font-semibold text-slate-500">Siap Operasional (100%)</div>
      <div class="text-2xl font-bold text-emerald-600 mt-1">{summary.readyCount} Tenant</div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm">
      <div class="text-xs font-semibold text-slate-500">Dalam Proses Onboarding</div>
      <div class="text-2xl font-bold text-amber-600 mt-1">{summary.inProgressCount} Tenant</div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm">
      <div class="text-xs font-semibold text-slate-500">Total Sub-Akun Pengguna</div>
      <div class="text-2xl font-bold text-slate-900 mt-1">{summary.totalSubAccounts} User</div>
    </div>
  </div>

  <!-- ONBOARDING CHECKLIST TABLE -->
  <DataTable
    title="Progres Onboarding Tenant"
    showSearch={true}
    searchPlaceholder="Cari apotek atau subdomain..."
    bind:searchValue={search}
    onSearchChange={() => void loadData()}
    {isLoading}
    totalCount={tenants.length}
    currentPage={1}
    totalPages={1}
    pageSize={tenants.length || 10}
    emptyText="Tidak ada data tenant."
  >
    {#snippet header()}
      <th class="py-3 px-4">Tenant</th>
      <th class="py-3 px-3 text-center">Subdomain</th>
      <th class="py-3 px-3 text-center">Owner</th>
      <th class="py-3 px-3 text-center">Cabang</th>
      <th class="py-3 px-3 text-center">Katalog</th>
      <th class="py-3 px-3 text-center">POS</th>
      <th class="py-3 px-4">Progres</th>
    {/snippet}

    {#snippet rows()}
      {#each tenants as t (t.id)}
        <tr class="hover:bg-slate-50/70 text-xs">
          <td class="py-3 px-4">
            <div class="font-semibold text-slate-900">{t.name}</div>
            <div class="text-[11px] text-slate-500 font-mono">{t.displaySubdomain}</div>
          </td>
          {#each [t.steps.hasSubdomain, t.steps.hasOwner, t.steps.hasBranch, t.steps.hasProducts, t.steps.hasSales] as done}
            <td class="py-3 px-3 text-center">
              {#if done}
                <CheckCircle2 class="w-4 h-4 text-emerald-500 inline-block" />
              {:else}
                <Circle class="w-4 h-4 text-slate-300 inline-block" />
              {/if}
            </td>
          {/each}
          <td class="py-3 px-4 min-w-[140px]">
            <div class="flex items-center gap-2">
              <div class="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div class="h-full bg-indigo-600 rounded-full" style="width: {t.progress.percent}%"></div>
              </div>
              <span class="text-[11px] font-semibold text-slate-700">{t.progress.percent}%</span>
            </div>
          </td>
        </tr>
      {/each}
    {/snippet}
  </DataTable>

  <!-- SUB-ACCOUNTS TABLE -->
  <DataTable
    title="Daftar Sub-Akun Terbaru (50 Terakhir)"
    showSearch={false}
    {isLoading}
    totalCount={subAccounts.length}
    currentPage={1}
    totalPages={1}
    pageSize={subAccounts.length || 50}
    emptyText="Belum ada sub-akun."
  >
    {#snippet header()}
      <th class="py-3 px-4">Nama Lengkap</th>
      <th class="py-3 px-3">Username / Email</th>
      <th class="py-3 px-3">Tenant</th>
      <th class="py-3 px-3">Cabang</th>
      <th class="py-3 px-3">Role</th>
      <th class="py-3 px-4 text-right">Status</th>
    {/snippet}

    {#snippet rows()}
      {#each subAccounts as u (u.id)}
        <tr class="hover:bg-slate-50/70 text-xs">
          <td class="py-3 px-4 font-semibold text-slate-900">{u.fullName}</td>
          <td class="py-3 px-3 text-slate-600">{u.username} • {u.email || "-"}</td>
          <td class="py-3 px-3 text-slate-700">{u.tenantName}</td>
          <td class="py-3 px-3 text-slate-600">{u.branchName || "Semua Cabang"}</td>
          <td class="py-3 px-3">
            <span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px] border border-indigo-200">
              {u.role}
            </span>
          </td>
          <td class="py-3 px-4 text-right">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold {u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">
              {u.isActive ? "Aktif" : "Nonaktif"}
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
