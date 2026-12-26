<script lang="ts">
  import { onMount } from "svelte";
  import { Calendar, Laptop, RefreshCw, ScrollText, ShieldAlert } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import AnomalyAlertPanel from "./AnomalyAlertPanel.svelte";

  let activeTab = $state<"traffic" | "audit">("traffic");
  let isLoading = $state(true);
  let statusGroup = $state("ALL");
  let search = $state("");
  let dateFrom = $state("");
  let dateTo = $state("");
  let summary = $state({ total: 0, error4xxCount: 0, error5xxCount: 0, errorRatePercent: 0, p95Ms: 0 });
  let anomalies = $state<any[]>([]);
  let anomalySeries = $state<any[]>([]);
  let trafficLogs = $state<any[]>([]);
  let auditLogs = $state<any[]>([]);

  let page = $state(1);
  let pageSize = $state(25);

  const statusOptions = [
    { value: "ALL", label: "Semua Status HTTP" },
    { value: "2XX", label: "2xx Sukses" },
    { value: "4XX", label: "4xx Client Error" },
    { value: "5XX", label: "5xx Server Error" }
  ];

  async function loadData() {
    isLoading = true;
    try {
      const [trafficRes, auditRes] = await Promise.all([
        api.console.getSystemLogs({
          statusGroup,
          search: search.trim() || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          limit: 300
        }),
        api.console.getAuditLogs({
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          search: search.trim() || undefined
        })
      ]);
      if (trafficRes?.success && trafficRes.data) {
        summary = trafficRes.data.summary || summary;
        anomalies = trafficRes.data.anomalies || [];
        anomalySeries = trafficRes.data.anomalySeries || [];
        trafficLogs = trafficRes.data.logs || [];
      }
      if (auditRes?.success) {
        auditLogs = auditRes.data || [];
      }
    } catch (err: any) {
      alertStore.danger("Gagal memuat log sistem", err?.message || "Terjadi kesalahan");
    } finally {
      isLoading = false;
    }
  }

  function applyTodayFilter() {
    const today = new Date().toISOString().slice(0, 10);
    dateFrom = today;
    dateTo = today;
    page = 1;
    void loadData();
  }

  function resetDateFilter() {
    dateFrom = "";
    dateTo = "";
    page = 1;
    void loadData();
  }

  function handleFilterByClient(clientQuery: string) {
    activeTab = "traffic";
    search = clientQuery;
    page = 1;
    void loadData();
  }

  onMount(() => {
    void loadData();
  });

  const pagedTraffic = $derived.by(() => {
    const start = (page - 1) * pageSize;
    return trafficLogs.slice(start, start + pageSize);
  });
  const totalTrafficPages = $derived(Math.max(1, Math.ceil(trafficLogs.length / pageSize)));

  function statusPillClass(code: number): string {
    if (code >= 500) return "bg-rose-50 text-rose-700 border-rose-200";
    if (code >= 400) return "bg-amber-50 text-amber-700 border-amber-200";
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
</script>

<div class="space-y-5">
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    <div class="min-w-0">
      <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
        <ScrollText class="w-5 h-5 text-indigo-600 shrink-0" />
        <span class="sm:hidden">Traffic &amp; Logs</span>
        <span class="hidden sm:inline">Traffic, Security Anomaly &amp; Request Logs</span>
      </h1>
      <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        Pelacakan IP &amp; Device ID klien, deteksi aktivitas anomali otomatis, serta audit platform
      </p>
    </div>

    <button
      type="button"
      disabled={isLoading}
      onclick={() => void loadData()}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-xs disabled:opacity-60 self-start shrink-0"
    >
      <RefreshCw class="w-3.5 h-3.5 {isLoading ? 'animate-spin' : ''}" />
      <span class="sm:hidden">Refresh</span>
      <span class="hidden sm:inline">Muat Ulang Log</span>
    </button>
  </div>

  <!-- KPI Ringkas -->
  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
    <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm min-w-0">
      <div class="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Request</span>
        <span class="hidden sm:inline">Request Terfilter</span>
      </div>
      <div class="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5 sm:mt-1">{summary.total}</div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm min-w-0">
      <div class="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">P95 Latency</div>
      <div class="text-xl sm:text-2xl font-bold text-indigo-600 mt-0.5 sm:mt-1">{summary.p95Ms} ms</div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm min-w-0">
      <div class="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Error Rate</span>
        <span class="hidden sm:inline">Error Rate (4xx/5xx)</span>
      </div>
      <div class="text-xl sm:text-2xl font-bold text-amber-600 mt-0.5 sm:mt-1">{summary.errorRatePercent}%</div>
    </div>
    <div class="bg-white rounded-xl border border-slate-200/90 p-3 sm:p-4 shadow-sm min-w-0">
      <div class="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
        <span class="sm:hidden">Anomali</span>
        <span class="hidden sm:inline">Alert Anomali Aktif</span>
      </div>
      <div class="text-xl sm:text-2xl font-bold {anomalies.length > 0 ? 'text-rose-600' : 'text-emerald-600'} mt-0.5 sm:mt-1">
        {anomalies.length}
      </div>
    </div>
  </div>

  <!-- Panel Alert & Grafik Tren Anomali -->
  <AnomalyAlertPanel
    {anomalies}
    {anomalySeries}
    onFilterClient={handleFilterByClient}
  />

  <!-- Filter Tanggal Global + Tabs -->
  <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
    <div class="flex flex-wrap gap-1.5 sm:gap-2">
      <button
        type="button"
        onclick={() => (activeTab = "traffic")}
        class="px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold {activeTab === 'traffic'
          ? 'bg-[#4F46E5] text-white'
          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
      >
        <span class="sm:hidden">API Logs ({trafficLogs.length})</span>
        <span class="hidden sm:inline">Live API Request Logs ({trafficLogs.length})</span>
      </button>
      <button
        type="button"
        onclick={() => (activeTab = "audit")}
        class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold {activeTab === 'audit'
          ? 'bg-[#4F46E5] text-white'
          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
      >
        <ShieldAlert class="w-3.5 h-3.5" />
        <span class="sm:hidden">Audit ({auditLogs.length})</span>
        <span class="hidden sm:inline">Platform Audit Logs ({auditLogs.length})</span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
      <Calendar class="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
      <input
        type="date"
        aria-label="Dari Tanggal"
        bind:value={dateFrom}
        onchange={() => {
          page = 1;
          void loadData();
        }}
        class="flex-1 sm:flex-none min-w-0 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
      />
      <span class="text-slate-400">s/d</span>
      <input
        type="date"
        aria-label="Sampai Tanggal"
        bind:value={dateTo}
        onchange={() => {
          page = 1;
          void loadData();
        }}
        class="flex-1 sm:flex-none min-w-0 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
      />
      <button
        type="button"
        onclick={applyTodayFilter}
        class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px]"
      >
        Hari Ini
      </button>
      {#if dateFrom || dateTo}
        <button
          type="button"
          onclick={resetDateFilter}
          class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-[11px]"
        >
          Reset
        </button>
      {/if}
    </div>
  </div>

  {#if activeTab === "traffic"}
    <DataTable
      title="Log Request HTTP API"
      showSearch={true}
      searchPlaceholder="Cari path, IP, Device ID..."
      bind:searchValue={search}
      onSearchChange={() => {
        page = 1;
        void loadData();
      }}
      {isLoading}
      totalCount={trafficLogs.length}
      currentPage={page}
      totalPages={totalTrafficPages}
      {pageSize}
      pageSizeOptions={[25, 50, 100]}
      onPageChange={(p) => (page = p)}
      onPageSizeChange={(s) => {
        pageSize = s;
        page = 1;
      }}
      emptyText="Belum ada request HTTP yang cocok dengan filter."
    >
      {#snippet filters()}
        <div class="w-full sm:w-44">
          <Select
            variant="white"
            bind:value={statusGroup}
            options={statusOptions}
            ariaLabel="Filter Status HTTP"
            onchange={() => {
              page = 1;
              void loadData();
            }}
          />
        </div>
      {/snippet}

      {#snippet header()}
        <th class="py-3 px-3 sm:px-4 text-[11px] font-bold uppercase tracking-wider text-slate-500">Waktu</th>
        <th class="py-3 px-2.5 sm:px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Endpoint</th>
        <th class="hidden md:table-cell py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">IP &amp; Device ID</th>
        <th class="hidden lg:table-cell py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Tenant / Role</th>
        <th class="py-3 px-2.5 sm:px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Status</th>
        <th class="hidden sm:table-cell py-3 px-4 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Latency</th>
      {/snippet}

      {#snippet rows()}
        {#each pagedTraffic as row (row.id)}
          <tr class="hover:bg-slate-50/70 text-xs">
            <td class="py-2.5 px-3 sm:px-4 font-mono text-[10px] sm:text-[11px] text-slate-500 whitespace-nowrap">
              <div>{new Date(row.ts).toLocaleTimeString("id-ID")}</div>
              <div class="hidden sm:block text-[10px] text-slate-400">{new Date(row.ts).toLocaleDateString("id-ID")}</div>
            </td>
            <td class="py-2.5 px-2.5 sm:px-3 font-mono text-slate-700 max-w-[170px] sm:max-w-none">
              <div class="truncate sm:whitespace-normal sm:break-all">
                <span class="font-bold text-slate-900 mr-1">{row.method}</span>
                <span>{row.path}</span>
              </div>
              <div class="md:hidden text-[10px] text-slate-400 truncate">
                {row.ipAddress || "-"} • {row.durationMs}ms
              </div>
            </td>
            <td class="hidden md:table-cell py-2.5 px-3 text-[11px]">
              <div class="font-mono font-semibold text-slate-800">{row.ipAddress || "-"}</div>
              <div class="flex items-center gap-1 text-[10px] text-slate-500 font-mono">
                <Laptop class="w-3 h-3 shrink-0" />
                <span class="truncate max-w-[140px]" title={row.deviceId || "-"}>
                  {row.deviceId || row.userAgent || "-"}
                </span>
              </div>
              {#if row.userAgent && row.deviceId}
                <div class="text-[9px] text-slate-400">{row.userAgent}</div>
              {/if}
            </td>
            <td class="hidden lg:table-cell py-2.5 px-3 text-slate-600">
              {row.tenantSubdomain || "-"} {row.userRole ? `• ${row.userRole}` : ""}
            </td>
            <td class="py-2.5 px-2.5 sm:px-3 whitespace-nowrap">
              <span class="px-1.5 sm:px-2 py-0.5 rounded-md text-[10px] font-bold font-mono border {statusPillClass(row.status)}">
                {row.status}
              </span>
            </td>
            <td class="hidden sm:table-cell py-2.5 px-4 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">{row.durationMs} ms</td>
          </tr>
        {/each}
      {/snippet}
    </DataTable>
  {:else}
    <div class="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
            <tr>
              <th class="py-3 px-3 sm:px-4 font-bold">Waktu</th>
              <th class="py-3 px-3 font-bold">Aksi</th>
              <th class="hidden sm:table-cell py-3 px-3 font-bold">Role</th>
              <th class="hidden md:table-cell py-3 px-4 font-bold">Metadata</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each auditLogs as log (log.id)}
              <tr class="hover:bg-slate-50/70">
                <td class="py-2.5 px-3 sm:px-4 text-slate-500 whitespace-nowrap text-[11px] sm:text-xs">
                  <span class="sm:hidden">{new Date(log.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} {new Date(log.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
                  <span class="hidden sm:inline">{new Date(log.createdAt).toLocaleString("id-ID")}</span>
                </td>
                <td class="py-2.5 px-3 max-w-[200px] sm:max-w-none">
                  <div class="font-mono font-bold text-indigo-700 truncate">{log.action}</div>
                  <div class="sm:hidden text-[10px] text-slate-500 truncate">{log.actorRole}</div>
                </td>
                <td class="hidden sm:table-cell py-2.5 px-3 font-semibold text-slate-700">{log.actorRole}</td>
                <td class="hidden md:table-cell py-2.5 px-4 font-mono text-[11px] text-slate-600 break-all">
                  {JSON.stringify(log.metadata || {})}
                </td>
              </tr>
            {:else}
              <tr>
                <td colspan="4" class="py-8 text-center text-slate-500">Belum ada audit log platform untuk filter ini.</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {/if}
</div>
