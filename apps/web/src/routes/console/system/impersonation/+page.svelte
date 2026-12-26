<script lang="ts">
  import { onMount } from "svelte";
  import { Eye, ExternalLink, RefreshCw, ShieldCheck } from "lucide-svelte";
  import { buildTenantSubdomainUrl, parseHostContext } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";

  let isLoading = $state(true);
  let isLaunching = $state(false);
  let tenants = $state<any[]>([]);
  let history = $state<any[]>([]);
  let selectedTenantId = $state("");
  let reason = $state("");

  const tenantOptions = $derived(
    tenants.map((t) => ({
      value: t.id,
      label: `${t.name} (${t.subdomain || t.code}.apoteku.id)`
    }))
  );

  async function loadData() {
    isLoading = true;
    try {
      const [tenantsRes, histRes] = await Promise.all([
        api.console.listTenants({ limit: 100 }),
        api.console.getImpersonationHistory()
      ]);
      if (tenantsRes?.success && tenantsRes.data) {
        tenants = tenantsRes.data.items || [];
        if (!selectedTenantId && tenants.length > 0) {
          selectedTenantId = tenants[0].id;
        }
      }
      if (histRes?.success) {
        history = histRes.data || [];
      }
    } catch (err: any) {
      alertStore.danger("Gagal memuat data support", err?.message || "Terjadi kesalahan");
    } finally {
      isLoading = false;
    }
  }

  async function handleStartSupportSession(e: Event) {
    e.preventDefault();
    if (!selectedTenantId) {
      alertStore.warning("Pilih Apotek", "Silakan pilih tenant apotek tujuan terlebih dahulu.");
      return;
    }
    isLaunching = true;
    try {
      const res = await api.console.impersonateTenant(
        selectedTenantId,
        reason.trim() || "Bantuan teknis Superadmin"
      );
      if (res?.success && res.data?.handoffCode) {
        const hostCtx = parseHostContext(window.location.host);
        const targetPath = `/store?handoff=${encodeURIComponent(res.data.handoffCode)}&support_mode=1`;
        const targetUrl =
          hostCtx.rootDomain === "localhost"
            ? `${window.location.origin}${targetPath}`
            : buildTenantSubdomainUrl(res.data.targetSubdomain, targetPath, window.location.href);
        alertStore.success("Support Session Dibuat", `Membuka store ${res.data.tenantName}...`);
        window.open(targetUrl, "_blank", "noopener,noreferrer");
        reason = "";
        await loadData();
      } else {
        alertStore.danger("Gagal membuat sesi support", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal membuat sesi support", err?.message || "Terjadi kesalahan");
    } finally {
      isLaunching = false;
    }
  }

  onMount(() => {
    void loadData();
  });
</script>

<div class="space-y-5">
  <div>
    <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
      <Eye class="w-5 h-5 text-indigo-600 shrink-0" />
      <span>Support &amp; Impersonation</span>
    </h1>
    <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
      Masuk ke workspace apotek tertentu dalam mode Support Session dengan jejak audit otomatis
    </p>
  </div>

  <!-- Launcher Card -->
  <form onsubmit={handleStartSupportSession} class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-5 shadow-sm max-w-2xl space-y-3.5 sm:space-y-4 text-xs">
    <div class="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-indigo-900">
      <ShieldCheck class="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
      <p class="text-[11px] leading-relaxed">
        Setiap akses *Support Session* menggunakan akun Superadmin Anda sendiri dengan token handoff berumur singkat dan dicatat permanen di <strong>Platform Audit Logs</strong>.
      </p>
    </div>

    <div>
      <label for="imp-tenant" class="block font-semibold text-slate-700 mb-1">Pilih Tenant Apotek Tujuan</label>
      <SearchableSelect
        id="imp-tenant"
        bind:value={selectedTenantId}
        options={tenantOptions}
        placeholder="Cari nama apotek atau subdomain..."
        disabled={isLoading}
      />
    </div>

    <div>
      <label for="imp-reason" class="block font-semibold text-slate-700 mb-1">Alasan Support / Nomor Tiket (Opsional)</label>
      <input
        id="imp-reason"
        type="text"
        bind:value={reason}
        placeholder="Contoh: Tiket #1042 - Bantuan cek stok opname cabang utama"
        class="w-full px-3 py-2 rounded-lg border border-slate-200"
      />
    </div>

    <div class="flex justify-end">
      <button
        type="submit"
        disabled={isLaunching || isLoading || !selectedTenantId}
        class="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-50"
      >
        <ExternalLink class="w-3.5 h-3.5" />
        {#if isLaunching}
          <span>Membuka...</span>
        {:else}
          <span class="sm:hidden">Masuk Store</span>
          <span class="hidden sm:inline">Masuk ke Store (Support Mode)</span>
        {/if}
      </button>
    </div>
  </form>

  <!-- Riwayat Sesi Impersonation -->
  <div class="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
    <div class="px-3.5 sm:px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
      <h2 class="text-xs font-bold uppercase tracking-wider text-slate-600 truncate">
        <span class="sm:hidden">Riwayat Support</span>
        <span class="hidden sm:inline">Riwayat Sesi Support &amp; Impersonation</span>
      </h2>
      <button type="button" onclick={() => void loadData()} class="text-xs text-indigo-600 hover:underline inline-flex items-center gap-1 shrink-0">
        <RefreshCw class="w-3 h-3" />
        <span>Refresh</span>
      </button>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs">
        <thead class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
          <tr>
            <th class="py-2.5 px-3 sm:px-4 font-bold">Waktu</th>
            <th class="hidden sm:table-cell py-2.5 px-3 font-bold">Superadmin</th>
            <th class="py-2.5 px-3 font-bold">Apotek</th>
            <th class="hidden md:table-cell py-2.5 px-4 font-bold">Alasan Support</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          {#each history as item (item.id)}
            <tr class="hover:bg-slate-50/70">
              <td class="py-2.5 px-3 sm:px-4 text-slate-500 whitespace-nowrap text-[11px] sm:text-xs">
                <span class="sm:hidden">{new Date(item.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} {new Date(item.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
                <span class="hidden sm:inline">{new Date(item.createdAt).toLocaleString("id-ID")}</span>
              </td>
              <td class="hidden sm:table-cell py-2.5 px-3 font-semibold text-slate-800">{item.actorName || item.actorUsername || "Superadmin"}</td>
              <td class="py-2.5 px-3 max-w-[180px] sm:max-w-none">
                <div class="font-semibold text-slate-900 truncate">{item.tenantName || "-"}</div>
                <div class="md:hidden text-[10px] text-slate-500 truncate">{item.metadata?.reason || item.actorUsername || "Support"}</div>
              </td>
              <td class="hidden md:table-cell py-2.5 px-4 text-slate-600">{item.metadata?.reason || "Bantuan teknis Superadmin"}</td>
            </tr>
          {:else}
            <tr>
              <td colspan="4" class="py-8 text-center text-slate-500">Belum ada riwayat sesi impersonation.</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</div>
