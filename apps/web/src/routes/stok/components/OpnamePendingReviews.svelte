<script lang="ts">
  import {
    CheckCircle2,
    ScanBarcode,
    RotateCcw,
    X,
    Hourglass,
    ShieldAlert,
    AlertTriangle
  } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";

  let {
    pendingOpnameDocs = [],
    isApprovingOpname = false,
    onApproveOpname,
    onRecountOpname,
    onRejectOpname,
    onEscalateToAudit,
    onOpenQrModal
  }: {
    pendingOpnameDocs: any[];
    isApprovingOpname?: boolean;
    onApproveOpname: (docId: string, docNumber: string) => Promise<void>;
    onRecountOpname: (docId: string, docNumber: string) => Promise<void>;
    onRejectOpname: (docId: string, docNumber: string) => Promise<void>;
    onEscalateToAudit: (item: any, doc: any) => void;
    onOpenQrModal: () => void;
  } = $props();
</script>

{#if pendingOpnameDocs.length === 0}
  <div class="bg-white rounded-2xl border border-slate-100 p-12 text-center space-y-3 shadow-xs">
    <div class="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-100">
      <CheckCircle2 class="w-8 h-8" />
    </div>
    <h3 class="text-sm font-bold text-slate-900">Semua Hasil SO Telah Direkonsiliasi</h3>
    <p class="text-xs text-slate-500 max-w-md mx-auto">
      Tidak ada antrean lembar kerja SO yang menunggu persetujuan. Petugas lapangan dapat memindai rak obat menggunakan scanner HP.
    </p>
    <button
      type="button"
      onclick={onOpenQrModal}
      class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
    >
      <ScanBarcode class="w-4 h-4" />
      <span>Mulai Sesi Opname Baru</span>
    </button>
  </div>
{:else}
  <div class="space-y-4">
    {#each pendingOpnameDocs as doc}
      <div class="bg-white rounded-2xl border border-amber-200/80 shadow-xs overflow-hidden">
        <!-- Header Dokumen Sesi SO -->
        <div class="bg-amber-50/70 border-b border-amber-100 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="font-mono font-black text-amber-900 text-sm">{doc.docNumber}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-black uppercase {doc.status === 'RECOUNT_REQUESTED' ? 'bg-purple-100 text-purple-700 border border-purple-200' : 'bg-amber-100 text-amber-800 border border-amber-300'}">
                {doc.status === 'RECOUNT_REQUESTED' ? 'Minta Hitung Ulang' : 'Menunggu Review'}
              </span>
              {#if doc.isStale}
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-700 border border-red-200 inline-flex items-center gap-1">
                  <Hourglass class="w-3 h-3" />
                  <span>&gt;24 Jam (Periksa Mutasi)</span>
                </span>
              {/if}
              {#if doc.hasDuplicateItems}
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-300 inline-flex items-center gap-1"
                  title="Terdapat obat & batch yang juga ada di dokumen SO Pending lain. Menyetujui dokumen ini akan otomatis membatalkan duplikatnya."
                >
                  <AlertTriangle class="w-3 h-3" />
                  <span>Duplikat Pending</span>
                </span>
              {/if}
            </div>
            <p class="text-xs text-slate-600">
              Dihitung oleh: <strong>{doc.performedByName || "Petugas Kasir"}</strong> &bull; {doc.date} ({doc.hoursAgo || 0} jam yang lalu)
            </p>
          </div>

          <!-- Tombol Aksi Supervisor untuk Dokumen Ini -->
          <div class="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isApprovingOpname}
              onclick={() => onApproveOpname(doc.id, doc.docNumber)}
              class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
              title="Setujui dan sinkronkan stok menggunakan rumus Delta Adjustment"
            >
              <CheckCircle2 class="w-4 h-4" />
              <span>Setujui (Terapkan Delta)</span>
            </button>

            <button
              type="button"
              onclick={() => onRecountOpname(doc.id, doc.docNumber)}
              class="px-3 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-amber-800 font-bold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Tugaskan petugas lapangan untuk mengecek fisik ulang rak ini"
            >
              <RotateCcw class="w-3.5 h-3.5 text-amber-600" />
              <span>Hitung Ulang</span>
            </button>

            <button
              type="button"
              onclick={() => onRejectOpname(doc.id, doc.docNumber)}
              class="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 font-bold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Batalkan sesi hitung cepat ini"
            >
              <X class="w-3.5 h-3.5" />
              <span>Tolak</span>
            </button>
          </div>
        </div>

        <!-- Tabel Komparasi Detail Tiap Obat di Dokumen Ini -->
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead class="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-100">
              <tr>
                <th class="py-2.5 px-4">Nama Obat & Batch</th>
                <th class="py-2.5 px-3 text-right">Fisik di Rak (T0)</th>
                <th class="py-2.5 px-3 text-right">Sistem (T0)</th>
                <th class="py-2.5 px-3 text-center">Selisih (Δ)</th>
                <th class="py-2.5 px-3 text-right">Mutasi Pasca Hitung</th>
                <th class="py-2.5 px-3 text-right">Stok Sistem Sekarang</th>
                <th class="py-2.5 px-3 text-right text-emerald-800 bg-emerald-50/50">Rekomendasi Saldo (Delta)</th>
                <th class="py-2.5 px-3 text-right">Dampak Nilai</th>
                <th class="py-2.5 px-4 text-center">Aksi Item</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              {#each (doc.items || []) as item}
                {@const postCountDelta = Number(item.postCountMovements ?? item.postCountMutation ?? 0)}
                <tr class="hover:bg-slate-50/60 transition-colors">
                  <td class="py-3 px-4 w-64">
                    <div class="font-bold text-slate-900">{item.productName}</div>
                    <div class="text-[11px] font-mono text-slate-500">
                      <strong>{item.batchNumber && item.batchNumber !== "-" ? item.batchNumber : "NON-BATCH"}</strong> &bull; {item.expiredDate && item.expiredDate !== "-" ? item.expiredDate : "Tanpa ED"}
                    </div>
                    {#if item.hasDuplicatePending && Array.isArray(item.duplicateDocNumbers) && item.duplicateDocNumbers.length > 0}
                      <div class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                        <AlertTriangle class="w-3 h-3 shrink-0" />
                        <span>Duplikat dengan {item.duplicateDocNumbers.join(", ")} (otomatis dibatalkan saat disetujui)</span>
                      </div>
                    {/if}
                  </td>
                  <td class="py-3 px-3 text-right font-mono font-black text-slate-900">
                    {item.actualQty} {item.unit}
                  </td>
                  <td class="py-3 px-3 text-right font-mono text-slate-500">
                    {item.systemQty} {item.unit}
                  </td>
                  <td class="py-3 px-3 text-center">
                    {#if item.differenceQty < 0}
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-red-100 text-red-700 font-mono">
                        {item.differenceQty}
                      </span>
                    {:else if item.differenceQty > 0}
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-blue-100 text-blue-700 font-mono">
                        +{item.differenceQty}
                      </span>
                    {:else}
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                        0 (Cocok)
                      </span>
                    {/if}
                  </td>
                  <td class="py-3 px-3 text-right font-mono text-slate-600">
                    {#if postCountDelta !== 0}
                      <span class="font-bold {postCountDelta < 0 ? 'text-amber-700' : 'text-emerald-700'}">
                        {postCountDelta > 0 ? `+${postCountDelta}` : postCountDelta} {item.unit}
                      </span>
                    {:else}
                      <span class="text-slate-400">0 mutasi</span>
                    {/if}
                  </td>
                  <td class="py-3 px-3 text-right font-mono font-bold text-slate-700">
                    {item.currentStock ?? item.systemQty} {item.unit}
                  </td>
                  <td class="py-3 px-3 text-right font-mono font-black text-emerald-700 bg-emerald-50/50">
                    {item.recommendedFinalStock ?? item.actualQty} {item.unit}
                  </td>
                  <td class="py-3 px-3 text-right font-mono font-bold {item.valueDifference < 0 ? 'text-red-600' : item.valueDifference > 0 ? 'text-blue-700' : 'text-slate-400'}">
                    {item.valueDifference > 0 ? `+${formatRupiah(item.valueDifference, false)}` : formatRupiah(item.valueDifference, false)}
                  </td>
                  <td class="py-3 px-4 text-center">
                    {#if item.differenceQty !== 0}
                      <button
                        type="button"
                        onclick={() => onEscalateToAudit(item, doc)}
                        class="px-2 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[10px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
                        title="Eskalasikan selisih janggal ini ke modul Audit"
                      >
                        <ShieldAlert class="w-3 h-3 text-red-600" />
                        <span>Audit</span>
                      </button>
                    {:else}
                      <span class="text-[10px] text-emerald-600 font-bold">&check; Valid</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/each}
  </div>
{/if}
