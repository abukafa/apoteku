<script lang="ts">
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { ConsoleMaintenanceState } from "../types";

  interface Props {
    open: boolean;
    maintenance: ConsoleMaintenanceState;
    onClose: () => void;
    onUpdated: (next: ConsoleMaintenanceState) => void;
  }

  let { open, maintenance, onClose, onUpdated }: Props = $props();

  let enabled = $state(false);
  let message = $state("");
  let scheduledAt = $state("");
  let isSaving = $state(false);

  $effect(() => {
    if (open) {
      enabled = maintenance.maintenanceMode;
      message =
        maintenance.maintenanceMessage ||
        "Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.";
      scheduledAt = maintenance.maintenanceScheduledAt
        ? maintenance.maintenanceScheduledAt.slice(0, 16)
        : "";
    }
  });

  async function handleSubmit(e: Event) {
    e.preventDefault();
    isSaving = true;
    try {
      const res = await api.console.setMaintenanceMode({
        maintenanceMode: enabled,
        maintenanceMessage: message,
        maintenanceScheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null
      });
      if (res?.success && res.data) {
        onUpdated(res.data);
        alertStore.success("Pengaturan Maintenance Disimpan", enabled ? "Mode Maintenance AKTIF" : "Sistem Normal");
        onClose();
      } else {
        alertStore.danger("Gagal menyimpan", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menyimpan", err?.message || "Terjadi kesalahan");
    } finally {
      isSaving = false;
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2.5 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2">
        <h3 class="text-sm font-bold text-slate-900 truncate">Atur Maintenance</h3>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm shrink-0">✕</button>
      </div>
      <form onsubmit={handleSubmit} class="p-4 sm:p-5 space-y-3 text-xs">
        <label class="flex items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div class="min-w-0">
            <div class="font-bold text-slate-900">Aktifkan Mode Maintenance</div>
            <div class="text-[11px] text-slate-500">Blokir akses API /store sementara (Console tetap aktif)</div>
          </div>
          <input type="checkbox" bind:checked={enabled} class="h-4 w-4 rounded text-amber-500 shrink-0" />
        </label>

        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="mt-msg">Pesan Maintenance</label>
          <textarea id="mt-msg" rows="3" bind:value={message} class="w-full px-3 py-2 rounded-lg border border-slate-200"></textarea>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="mt-sched">Jadwal Berikutnya (Opsional)</label>
          <input id="mt-sched" type="datetime-local" bind:value={scheduledAt} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
        </div>

        <div class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={onClose} class="px-3.5 sm:px-4 py-2 rounded-lg border border-slate-200 text-slate-600">
            Batal
          </button>
          <button type="submit" disabled={isSaving} class="px-3.5 sm:px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60">
            {#if isSaving}
              Menyimpan...
            {:else}
              <span class="sm:hidden">Simpan</span>
              <span class="hidden sm:inline">Simpan Pengaturan</span>
            {/if}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
