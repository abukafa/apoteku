<script lang="ts">
  import { onMount } from "svelte";
  import { GitBranch } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import ModalKelolaTenant from "../modals/ModalKelolaTenant.svelte";
  import type { ConsolePlan, ConsoleTenantRow } from "../types";

  const isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");

  let isLoading = $state(true);
  let search = $state("");
  let summary = $state({ totalBranches: 0, totalQuota: 0, atLimitCount: 0 });
  let items = $state<any[]>([]);
  let plans = $state<ConsolePlan[]>([]);
  let editTarget = $state<ConsoleTenantRow | null>(null);

  async function loadData() {
    isLoading = true;
    try {
      const [brRes, tRes] = await Promise.all([
        api.console.getBranchesOverview(search.trim() || undefined),
        api.console.listTenants({ limit: 5 })
      ]);
      if (brRes?.success && brRes.data) {
        summary = brRes.data.summary;
        items = brRes.data.items || [];
      }
      if (tRes?.success && tRes.data?.plans) {
        plans = tRes.data.plans;
      }
    } catch (err: any) {
      alertStore.danger("Gagal memuat kuota cabang", err?.message || "Terjadi kesalahan");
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
        Cabang &amp; Kuota
      </h1>
      <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        Monitoring kuota cabang aktif
      </p>
    </div>

    {#if !isSuperAdmin}
      <a
        href="/store/pengaturan?tab=cabang"
        class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm self-start sm:self-auto"
      >
        <GitBranch class="w-4 h-4" />
        <span class="sm:hidden">Kelola Cabang</span>
        <span class="hidden sm:inline">Kelola Cabang di Store</span>
      </a>
    {/if}
  </div>

  <!-- KPI SUMMARY -->
  <div class="grid grid-cols-3 gap-2 sm:gap-4">
    <div class="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-4 shadow-sm min-w-0">
      <div class="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Cabang</span>
        <span class="hidden sm:inline">Total Cabang Terdaftar</span>
      </div>
      <div class="text-base sm:text-2xl font-bold text-slate-900 mt-0.5 sm:mt-1 truncate">
        {summary.totalBranches} <span class="hidden sm:inline">Cabang</span>
      </div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-4 shadow-sm min-w-0">
      <div class="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Kuota</span>
        <span class="hidden sm:inline">Total Kuota Paket</span>
      </div>
      <div class="text-base sm:text-2xl font-bold text-indigo-600 mt-0.5 sm:mt-1 truncate">
        {summary.totalQuota} <span class="hidden sm:inline">Slot</span>
        {#if (summary as any).unlimitedCount > 0}
          <span class="text-[10px] sm:text-xs font-medium text-emerald-600 ml-0.5 sm:ml-1">(+{(summary as any).unlimitedCount} ∞)</span>
        {/if}
      </div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-4 shadow-sm min-w-0">
      <div class="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Limit</span>
        <span class="hidden sm:inline">Tenant Mencapai Limit</span>
      </div>
      <div class="text-base sm:text-2xl font-bold text-amber-600 mt-0.5 sm:mt-1 truncate">
        {summary.atLimitCount} <span class="hidden sm:inline">Tenant</span>
      </div>
    </div>
  </div>

  <!-- BRANCH QUOTA LIST -->
  <div class="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
    <div class="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <h2 class="text-sm font-bold text-slate-900">Pemakaian Kuota Cabang per Tenant</h2>
      <input
        type="text"
        bind:value={search}
        oninput={() => void loadData()}
        placeholder="Cari apotek atau subdomain..."
        class="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:border-indigo-500 sm:w-64"
      />
    </div>

    <div class="divide-y divide-slate-100">
      {#if isLoading}
        <div class="py-10 text-center text-xs text-slate-400">Memuat data cabang & kuota...</div>
      {:else if items.length === 0}
        <div class="py-10 text-center text-xs text-slate-400">Tidak ada data tenant.</div>
      {:else}
        {#each items as item (item.id)}
          <div class="p-3.5 sm:p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span class="text-sm font-bold text-slate-900 truncate">{item.name}</span>
                  <span class="hidden sm:inline text-[11px] font-mono text-slate-500 truncate">{item.displaySubdomain}</span>
                  <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold truncate max-w-[140px] sm:max-w-none">
                    {item.planName || "Belum Ada Paket"}
                  </span>
                </div>
                <div class="mt-1.5 flex flex-wrap items-center gap-2 sm:gap-3">
                  <div class="flex items-center gap-2 min-w-[140px] sm:min-w-[200px] max-w-xs flex-1">
                    <div class="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        class="h-full rounded-full {item.quota.isAtLimit ? 'bg-amber-500' : 'bg-emerald-500'}"
                        style="width: {item.isUnlimitedBranches ? 25 : item.quota.usagePercent}%"
                      ></div>
                    </div>
                    <span class="text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {item.quota.used}/{item.isUnlimitedBranches ? "∞" : item.quota.max} <span class="hidden sm:inline">Cabang</span><span class="sm:hidden">Cbg</span>
                    </span>
                  </div>
                  {#if item.userQuota}
                    <span class="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold border {item.userQuota.isAtLimit ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-indigo-50 text-indigo-700 border-indigo-200'}">
                      User {item.userQuota.used}/{item.userQuota.isUnlimited ? "∞" : item.userQuota.max}
                      <span class="hidden sm:inline">{item.userQuota.perBranchLimit > 0 ? ` (${item.userQuota.perBranchLimit}/cabang)` : ""}</span>
                    </span>
                  {/if}
                </div>
              </div>

              {#if isSuperAdmin}
                <button
                  type="button"
                  onclick={() =>
                    (editTarget = {
                      ...item,
                      planCode: item.planCode,
                      subscriptionStatus: item.subscriptionStatus || "ACTIVE",
                      isActive: true,
                      branchCount: item.quota.used,
                      userCount: item.userCount || 0,
                      maxBranches: item.maxBranches ?? item.quota.max,
                      maxUsers: item.maxUsers ?? 3,
                      userQuotaPerBranch: item.userQuotaPerBranch ?? 0,
                      pricingModel: item.pricingModel || "FLAT",
                      email: null,
                      phone: null,
                      billingCycle: null,
                      planPrice: null,
                      pendingInvoiceId: null,
                      createdAt: ""
                    })}
                  class="px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shrink-0"
                >
                  <span class="sm:hidden">Kuota</span>
                  <span class="hidden sm:inline">Atur Kuota</span>
                </button>
              {/if}
            </div>

            {#if item.branches && item.branches.length > 0}
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5 pt-1">
                {#each item.branches as br (br.id)}
                  <div class="rounded-lg bg-slate-50 border border-slate-200/70 p-2.5 text-xs min-w-0">
                    <div class="font-semibold text-slate-800 truncate">{br.code} — {br.name}</div>
                    <div class="text-[11px] text-slate-500 truncate mt-0.5">{br.address || "Alamat belum diisi"}</div>
                    <div class="hidden sm:block text-[10px] text-slate-400 mt-1 truncate">
                      SIA: {br.siaNumber || "-"} • SIPA: {br.sipaNumber?.[0] || "-"}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </div>
</div>

<ModalKelolaTenant
  tenant={editTarget}
  {plans}
  onClose={() => (editTarget = null)}
  onSuccess={() => void loadData()}
/>
