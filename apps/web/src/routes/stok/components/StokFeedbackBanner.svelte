<script lang="ts">
  import { CheckCircle2, ArrowRight, X } from "lucide-svelte";

  let {
    banner = $bindable(null),
    onViewDetail
  }: {
    banner: {
      message: string;
      subtext?: string;
      targetTab?: "kartu_stok" | "riwayat_opname";
    } | null;
    onViewDetail?: (targetTab: "kartu_stok" | "riwayat_opname") => void;
  } = $props();
</script>

{#if banner}
  <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in duration-150">
    <div class="flex items-start gap-3">
      <CheckCircle2 class="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
      <div>
        <div class="text-xs font-bold text-emerald-950">{banner.message}</div>
        {#if banner.subtext}
          <div class="text-[11px] text-emerald-700 mt-0.5">{banner.subtext}</div>
        {/if}
      </div>
    </div>
    <div class="flex items-center gap-2 self-end sm:self-center">
      {#if banner.targetTab && onViewDetail}
        <button
          type="button"
          onclick={() => {
            if (banner?.targetTab && onViewDetail) {
              onViewDetail(banner.targetTab);
            }
            banner = null;
          }}
          class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
        >
          Lihat<span class="hidden md:inline"> Riwayat Selisih</span>
          <ArrowRight class="w-3.5 h-3.5" />
        </button>
      {/if}
      <button
        type="button"
        onclick={() => (banner = null)}
        class="p-1 text-emerald-600 hover:text-emerald-900 rounded-lg cursor-pointer"
        aria-label="Tutup Notifikasi"
      >
        <X class="w-4 h-4" />
      </button>
    </div>
  </div>
{/if}
