<script lang="ts">
  import { onMount } from "svelte";
  import { AlertTriangle, CheckCircle2, Database, RefreshCw, Terminal, Trash2, Wrench } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  let isLoading = $state(true);
  let isSaving = $state(false);
  let actionBusy = $state<string | null>(null);
  let maintenanceMode = $state(false);
  let maintenanceMessage = $state(
    "Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi."
  );
  let maintenanceScheduledAt = $state("");
  let quickActionOutput = $state<{
    action: string;
    summary: string;
    details: string[];
    executedAt: string;
  } | null>(null);
  let maintenanceLogs = $state<any[]>([]);

  async function loadData() {
    isLoading = true;
    try {
      const [healthRes, logsRes] = await Promise.all([
        api.console.getSystemHealth(),
        api.console.getAuditLogs()
      ]);
      if (healthRes?.success && healthRes.data?.maintenance) {
        const m = healthRes.data.maintenance;
        maintenanceMode = Boolean(m.maintenanceMode);
        maintenanceMessage = m.maintenanceMessage || maintenanceMessage;
        maintenanceScheduledAt = m.maintenanceScheduledAt
          ? new Date(m.maintenanceScheduledAt).toISOString().slice(0, 16)
          : "";
      }
      if (logsRes?.success && Array.isArray(logsRes.data)) {
        const allowed = new Set(["MAINTENANCE_TOGGLE", "BACKUP_TRIGGER", "CACHE_CLEAR", "DOCKER_CHECK"]);
        maintenanceLogs = logsRes.data.filter((l: any) => allowed.has(String(l.action)));
      }
    } catch (err: any) {
      alertStore.danger("Gagal memuat pengaturan maintenance", err?.message || "Terjadi kesalahan");
    } finally {
      isLoading = false;
    }
  }

  async function handleSaveMaintenance(e: Event) {
    e.preventDefault();
    isSaving = true;
    try {
      const res = await api.console.setMaintenanceMode({
        maintenanceMode,
        maintenanceMessage: maintenanceMessage.trim(),
        maintenanceScheduledAt: maintenanceScheduledAt ? new Date(maintenanceScheduledAt).toISOString() : null
      });
      if (res?.success) {
        alertStore.success(
          maintenanceMode ? "Mode Maintenance Aktif" : "Mode Normal Aktif",
          "Pengaturan maintenance sistem berhasil diperbarui."
        );
        await loadData();
      } else {
        alertStore.danger("Gagal menyimpan", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menyimpan", err?.message || "Terjadi kesalahan");
    } finally {
      isSaving = false;
    }
  }

  async function runAction(action: "docker-check" | "backup-db" | "clear-cache") {
    actionBusy = action;
    try {
      const res = await api.console.runSystemAction(action);
      if (res?.success && res.data) {
        quickActionOutput = res.data;
        alertStore.success("Aksi Sistem Selesai", res.data.summary);
        await loadData();
      } else {
        alertStore.danger("Gagal menjalankan aksi", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menjalankan aksi", err?.message || "Terjadi kesalahan");
    } finally {
      actionBusy = null;
    }
  }

  onMount(() => {
    void loadData();
  });
</script>

<div class="space-y-5">
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    <div class="min-w-0">
      <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
        <Wrench class="w-5 h-5 text-indigo-600 shrink-0" />
        <span class="sm:hidden">Maintenance</span>
        <span class="hidden sm:inline">Maintenance Mode, Backup &amp; Cache</span>
      </h1>
      <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
        Kontrol pemeliharaan sistem terpusat, flush cache runtime, serta cek container &amp; snapshot database
      </p>
    </div>

    <span
      class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold border self-start shrink-0 {maintenanceMode
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200'}"
    >
      {#if maintenanceMode}
        <AlertTriangle class="w-3.5 h-3.5" />
        <span class="sm:hidden">MAINT ON</span>
        <span class="hidden sm:inline">MAINTENANCE ON</span>
      {:else}
        <CheckCircle2 class="w-3.5 h-3.5" />
        <span class="sm:hidden">NORMAL</span>
        <span class="hidden sm:inline">SISTEM NORMAL</span>
      {/if}
    </span>
  </div>

  <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
    <!-- Form Maintenance Mode -->
    <form onsubmit={handleSaveMaintenance} class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-5 shadow-sm space-y-4 text-xs">
      <h2 class="text-sm font-bold text-slate-900">Kontrol Maintenance Mode</h2>

      <div class="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
        <div>
          <div class="font-bold text-slate-900">Aktifkan Mode Maintenance Global</div>
          <p class="text-[11px] text-slate-500 mt-0.5">
            Saat aktif, akses halaman Store &amp; API operasional apotek ditahan (Superadmin Console tetap terbuka).
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={maintenanceMode}
          aria-label="Toggle Maintenance"
          onclick={() => (maintenanceMode = !maintenanceMode)}
          class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors {maintenanceMode
            ? 'bg-amber-500'
            : 'bg-slate-300'}"
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition {maintenanceMode
              ? 'translate-x-5'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div>
        <label for="m-sched" class="block font-semibold text-slate-700 mb-1">Jadwal Maintenance Berikutnya (Opsional)</label>
        <input
          id="m-sched"
          type="datetime-local"
          bind:value={maintenanceScheduledAt}
          class="w-full px-3 py-2 rounded-lg border border-slate-200"
        />
      </div>

      <div>
        <label for="m-msg" class="block font-semibold text-slate-700 mb-1">Pesan Informasi untuk Pengguna Apotek</label>
        <textarea
          id="m-msg"
          rows="3"
          bind:value={maintenanceMessage}
          required
          class="w-full px-3 py-2 rounded-lg border border-slate-200"
        ></textarea>
      </div>

      <div class="flex justify-end">
        <button
          type="submit"
          disabled={isSaving || isLoading}
          class="px-3.5 sm:px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60"
        >
          {#if isSaving}
            Menyimpan...
          {:else}
            <span class="sm:hidden">Simpan</span>
            <span class="hidden sm:inline">Simpan Status Maintenance</span>
          {/if}
        </button>
      </div>
    </form>

    <!-- System Tools & Output -->
    <div class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-5 shadow-sm space-y-4 text-xs">
      <div>
        <h2 class="text-sm font-bold text-slate-900">Utilitas Runtime &amp; Backup</h2>
        <p class="text-[11px] text-slate-500 mt-0.5 line-clamp-2 sm:line-clamp-none">
          Eksekusi cepat aksi pemeliharaan backend dan lihat hasil diagnostiknya secara langsung.
        </p>
      </div>

      <div class="grid grid-cols-3 gap-2 sm:gap-2.5">
        <button
          type="button"
          disabled={actionBusy !== null}
          onclick={() => void runAction("clear-cache")}
          class="flex flex-col items-start gap-1 sm:gap-1.5 p-2.5 sm:p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-left disabled:opacity-50"
        >
          <Trash2 class="w-4 h-4 text-indigo-600" />
          <span class="font-bold text-slate-900 text-[11px] sm:text-xs">{actionBusy === "clear-cache" ? "Proses..." : "Clear Cache"}</span>
          <span class="hidden sm:block text-[10px] text-slate-500">Flush cache runtime</span>
        </button>

        <button
          type="button"
          disabled={actionBusy !== null}
          onclick={() => void runAction("docker-check")}
          class="flex flex-col items-start gap-1 sm:gap-1.5 p-2.5 sm:p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-left disabled:opacity-50"
        >
          <Terminal class="w-4 h-4 text-emerald-600" />
          <span class="font-bold text-slate-900 text-[11px] sm:text-xs">{actionBusy === "docker-check" ? "Proses..." : "Docker"}</span>
          <span class="hidden sm:block text-[10px] text-slate-500">Cek status container VPS</span>
        </button>

        <button
          type="button"
          disabled={actionBusy !== null}
          onclick={() => void runAction("backup-db")}
          class="flex flex-col items-start gap-1 sm:gap-1.5 p-2.5 sm:p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-left disabled:opacity-50"
        >
          <Database class="w-4 h-4 text-amber-600" />
          <span class="font-bold text-slate-900 text-[11px] sm:text-xs">{actionBusy === "backup-db" ? "Proses..." : "Backup DB"}</span>
          <span class="hidden sm:block text-[10px] text-slate-500">Catat snapshot audit DB</span>
        </button>
      </div>

      {#if quickActionOutput}
        <div class="rounded-xl bg-slate-900 text-slate-100 p-4 font-mono text-[11px] space-y-1.5">
          <div class="flex items-center justify-between text-emerald-400 font-bold">
            <span>[{quickActionOutput.action.toUpperCase()}]</span>
            <span class="text-slate-400 text-[10px]">{new Date(quickActionOutput.executedAt).toLocaleTimeString("id-ID")}</span>
          </div>
          <div class="text-white">{quickActionOutput.summary}</div>
          {#each quickActionOutput.details as line}
            <div class="text-slate-300">• {line}</div>
          {/each}
        </div>
      {/if}
    </div>
  </div>

  <!-- Riwayat Aksi Maintenance -->
  <div class="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
    <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-600">Riwayat Aksi Maintenance &amp; Sistem</h3>
      <button type="button" onclick={() => void loadData()} class="text-xs text-indigo-600 hover:underline inline-flex items-center gap-1">
        <RefreshCw class="w-3 h-3" />
        <span>Refresh</span>
      </button>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs">
        <thead class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
          <tr>
            <th class="py-2.5 px-3 sm:px-4 font-bold">Waktu</th>
            <th class="py-2.5 px-3 font-bold">Aksi</th>
            <th class="hidden sm:table-cell py-2.5 px-4 font-bold">Detail</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          {#each maintenanceLogs as log (log.id)}
            <tr class="hover:bg-slate-50/70">
              <td class="py-2.5 px-3 sm:px-4 text-slate-500 whitespace-nowrap text-[11px] sm:text-xs">
                <span class="sm:hidden">{new Date(log.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} {new Date(log.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
                <span class="hidden sm:inline">{new Date(log.createdAt).toLocaleString("id-ID")}</span>
              </td>
              <td class="py-2.5 px-3 font-mono font-bold text-indigo-700">{log.action}</td>
              <td class="hidden sm:table-cell py-2.5 px-4 font-mono text-[11px] text-slate-600 break-all">{JSON.stringify(log.metadata || {})}</td>
            </tr>
          {:else}
            <tr>
              <td colspan="3" class="py-6 text-center text-slate-500">Belum ada riwayat aksi maintenance.</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</div>
