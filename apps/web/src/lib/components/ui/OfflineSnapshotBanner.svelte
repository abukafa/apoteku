<script lang="ts">
  import { WifiOff, Clock } from "lucide-svelte";
  import { formatSnapshotTimestamp } from "$lib/stores/readSnapshotCache";

  interface Props {
    syncedAt?: string | null;
    scopeLabel?: string;
    detail?: string;
  }

  let {
    syncedAt = null,
    scopeLabel = "Data Lokal (Offline Read-Only)",
    detail = "Menampilkan salinan data terakhir yang tersinkron saat online. Aksi tambah/ubah/hapus dikunci sementara hingga koneksi kembali."
  }: Props = $props();

  let formattedTime = $derived(formatSnapshotTimestamp(syncedAt));
</script>

<div class="rounded-xl sm:rounded-2xl border border-amber-200 bg-amber-50/90 px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-amber-900 shadow-xs">
  <div class="flex items-start gap-2 sm:gap-2.5 min-w-0">
    <div class="p-1.5 rounded-lg bg-amber-100 text-amber-700 shrink-0 mt-0.5">
      <WifiOff class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
    </div>
    <div class="text-xs leading-relaxed min-w-0">
      <div class="font-extrabold tracking-tight truncate">{scopeLabel}</div>
      <p class="text-[11px] text-amber-800/90 font-medium line-clamp-2 sm:line-clamp-none">{detail}</p>
    </div>
  </div>
</div>
