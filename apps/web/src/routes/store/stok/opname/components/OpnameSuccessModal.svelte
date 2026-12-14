<script lang="ts">
  import { CheckCircle2 } from "lucide-svelte";

  let {
    open = $bindable(false),
    docNumber = "",
    onStartNewSession
  }: {
    open?: boolean;
    docNumber: string;
    onStartNewSession: () => void;
  } = $props();
</script>

{#if open}
  <div class="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
    <div class="bg-slate-800 border border-slate-700 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl animate-in zoom-in-95">
      <div class="w-14 h-14 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
        <CheckCircle2 class="w-8 h-8" />
      </div>

      <div class="space-y-1">
        <h3 class="text-base font-black text-white">Lembar SO Terkirim</h3>
        <p class="text-xs font-mono text-emerald-400">{docNumber}</p>
        <p class="text-xs text-slate-300 pt-1">
          Data tersimpan sebagai draft pending untuk verifikasi Supervisor.
        </p>
      </div>

      <div class="pt-2 space-y-2">
        <button
          type="button"
          onclick={onStartNewSession}
          class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors cursor-pointer"
        >
          Mulai Sesi Hitung Baru
        </button>
        <a
          href="/store/stok"
          class="w-full py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold text-xs block transition-colors"
        >
          Kembali ke Modul Stok
        </a>
      </div>
    </div>
  </div>
{/if}
