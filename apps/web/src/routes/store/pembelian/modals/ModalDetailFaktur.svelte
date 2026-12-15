<script lang="ts">
  import { Check, Pencil, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { api } from "$lib/services/api";
  import { formatRupiah } from "@apoteku/core";
  import type { InvoiceItemRow, PurchaseInvoiceRecord } from "../types";
  import { fetchInvoiceDetail } from "../utils";

  let {
    open = $bindable(false),
    invoice,
    products = [],
    canCorrectSku = false,
    onCorrected
  }: {
    open: boolean;
    invoice: PurchaseInvoiceRecord | null;
    products?: any[];
    canCorrectSku?: boolean;
    onCorrected?: () => Promise<void>;
  } = $props();

  let displayInvoice = $state<PurchaseInvoiceRecord | null>(null);
  let editingItem = $state<InvoiceItemRow | null>(null);
  let newProductId = $state("");
  let newBatchNo = $state("");
  let newExpiredDate = $state("");
  let correctionNotes = $state("");
  let isSavingCorrection = $state(false);

  $effect(() => {
    displayInvoice = invoice;
  });

  $effect(() => {
    if (!open) {
      editingItem = null;
      correctionNotes = "";
    }
  });

  let selectableProducts = $derived(
    (products || []).filter((p) => p?.productType !== "SERVICE" && p?.productType !== "BUNDLE")
  );

  function startCorrectItem(item: InvoiceItemRow) {
    if (!canCorrectSku || !item.id) return;
    editingItem = item;
    newProductId = item.productId || "";
    newBatchNo = item.batchNo || "";
    newExpiredDate = item.expiredDate && item.expiredDate !== "-" ? item.expiredDate : "";
    correctionNotes = "";
  }

  async function submitSkuCorrection() {
    if (!canCorrectSku || !displayInvoice || !editingItem?.id) return;
    if (!newProductId) {
      alertStore.warning("Pilih Produk", "Pilih produk (SKU) tujuan koreksi terlebih dahulu.");
      return;
    }
    if (correctionNotes.trim().length < 3) {
      alertStore.warning("Catatan Wajib Diisi", "Tuliskan alasan koreksi SKU faktur (minimal 3 karakter).");
      return;
    }

    isSavingCorrection = true;
    try {
      const res = await api.erp.correctPurchaseItemSku(displayInvoice.id, editingItem.id, {
        newProductId,
        newBatchNo: newBatchNo.trim() ? newBatchNo.trim().toUpperCase() : null,
        newExpiredDate: newExpiredDate.trim() || null,
        notes: correctionNotes.trim()
      });

      if (!res?.success) {
        throw new Error(res?.error || "Gagal mengoreksi SKU item faktur.");
      }

      alertStore.success(
        "SKU Faktur Dikoreksi",
        res.message || "Item faktur, stok batch, dan rekonsiliasi stok minus berhasil diperbarui."
      );
      editingItem = null;
      correctionNotes = "";
      displayInvoice = await fetchInvoiceDetail(displayInvoice);
      if (onCorrected) await onCorrected();
    } catch (err: any) {
      alertStore.danger("Gagal Koreksi SKU", err?.message || "Terjadi kesalahan saat menyimpan koreksi SKU.");
    } finally {
      isSavingCorrection = false;
    }
  }
</script>

{#if open && displayInvoice}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono font-bold {displayInvoice.isCredit === false ? 'text-emerald-700' : 'text-brand-blue'} text-xs">{displayInvoice.invoiceNumber}</span>
            {#if displayInvoice.isCredit === false}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Pembelian Langsung (Lunas)
              </span>
            {/if}
          </div>
          <div class="font-bold text-slate-900 text-sm mt-0.5">{displayInvoice.supplierName}</div>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
        <div>Cabang: <strong>{displayInvoice.branchName}</strong></div>
        <div>Petugas: <strong>{displayInvoice.receivedByName || "Petugas Gudang"}</strong></div>
        <div>{displayInvoice.isCredit === false ? "Tgl Pembelian" : "Tgl Faktur"}: <strong class="font-mono">{displayInvoice.invoiceDate}</strong></div>
        {#if displayInvoice.isCredit === false}
          <div>
            Sumber Dana:
            <strong class="text-emerald-700">
              {displayInvoice.paymentAccount === "KAS_BRANKAS"
                ? "Tunai — Kas Brankas"
                : displayInvoice.paymentAccount === "BANK_TRANSFER"
                  ? "Transfer Bank"
                  : "Tunai — Kas Laci Kasir"}
            </strong>
          </div>
        {:else}
          <div>Jatuh Tempo: <strong class="font-mono text-brand-red-600">{displayInvoice.dueDate}</strong></div>
        {/if}
        <div>PPN: <strong>{displayInvoice.taxPercent}% ({displayInvoice.itemsCount} Item)</strong></div>
        <div>Catatan: <strong>{displayInvoice.notes}</strong></div>
      </div>

      <div class="grid grid-cols-3 gap-2 text-center text-xs">
        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div class="text-slate-500 text-[10px]">Total Tagihan</div>
          <div class="font-mono font-bold text-slate-900">{formatRupiah(displayInvoice.totalAmount)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <div class="text-emerald-700 text-[10px]">Sudah Dibayar</div>
          <div class="font-mono font-bold text-emerald-700">{formatRupiah(displayInvoice.paidAmount)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-red-50 border border-red-200">
          <div class="text-red-700 text-[10px]">Sisa Hutang</div>
          <div class="font-mono font-bold text-red-700">
            {formatRupiah(displayInvoice.totalAmount - displayInvoice.paidAmount)}
          </div>
        </div>
      </div>

      <!-- RINCIAN ITEM OBAT MASUK -->
      {#if displayInvoice.items && displayInvoice.items.length > 0}
        <div class="space-y-2 text-xs">
          <div class="font-bold text-slate-800 flex justify-between items-center">
            <span>Rincian Item Obat ({displayInvoice.items.length} Macam)</span>
            <span class="text-[11px] text-slate-500 font-mono">Tervalidasi Gudang</span>
          </div>
          <div class="border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th class="py-2 px-3">Nama Obat</th>
                  <th class="py-2 px-3">Batch &amp; ED</th>
                  <th class="py-2 px-3 text-center">Qty</th>
                  <th class="py-2 px-3 text-right">Harga Beli</th>
                  <th class="py-2 px-3 text-center">Disc%</th>
                  <th class="py-2 px-3 text-right">Subtotal</th>
                  <th class="py-2 px-3 text-center">Grow &amp; Katalog</th>
                  {#if canCorrectSku}
                    <th class="py-2 px-3 text-center">Aksi</th>
                  {/if}
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                {#each displayInvoice.items as item}
                  {@const gp = Number(item.growPrice || 0)}
                  {@const gpct = Number(item.growPercent || 0)}
                  <tr class="hover:bg-slate-50/50">
                    <td class="py-2 px-3 font-medium text-slate-900">{item.productName}</td>
                    <td class="py-2 px-3 font-mono text-[11px] text-slate-600">
                      {item.batchNo || "NON-BATCH"} <span class="text-slate-400">(ED: {item.expiredDate || "-"})</span>
                    </td>
                    <td class="py-2 px-3 text-center font-bold text-slate-800 font-mono">
                      {item.qty} {item.unit}
                    </td>
                    <td class="py-2 px-3 text-right font-mono text-slate-700">
                      {formatRupiah(item.hna)}
                    </td>
                    <td class="py-2 px-3 text-center font-mono text-slate-600">
                      {item.disc1}%
                    </td>
                    <td class="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatRupiah(item.subtotal || (item.qty * item.hna * (1 - item.disc1 / 100)))}
                    </td>
                    <td class="py-2 px-3 text-center">
                      <div class="flex flex-col items-center gap-0.5">
                        {#if gp !== 0}
                          <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono font-bold text-[10px] {gp > 0 ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                            <span>{gpct > 0 ? "+" : ""}{gpct}%</span>
                            <span>({gp > 0 ? "+" : ""}{formatRupiah(gp, false)})</span>
                          </span>
                        {:else}
                          <span class="text-[10px] text-slate-400 font-mono">0%</span>
                        {/if}
                        {#if item.updateCatalogHna}
                          <div class="flex items-center gap-1 flex-wrap justify-center">
                            <span class="px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[9px] font-bold">
                              HNA ✓
                            </span>
                            {#if item.salePriceUpdated}
                              <span class="px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold">
                                HJA ✓
                              </span>
                            {/if}
                          </div>
                        {/if}
                      </div>
                    </td>
                    {#if canCorrectSku}
                      <td class="py-2 px-3 text-center">
                        {#if item.id}
                          <button
                            type="button"
                            onclick={() => startCorrectItem(item)}
                            title="Koreksi Produk (SKU), Batch, atau ED tanpa mengubah nilai tagihan"
                            class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50 text-slate-700 hover:text-amber-800 text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap"
                          >
                            <Pencil class="w-3 h-3" />
                            <span>Koreksi SKU</span>
                          </button>
                        {/if}
                      </td>
                    {/if}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          {#if editingItem && canCorrectSku}
            <div class="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
              <div class="flex items-center justify-between">
                <div>
                  <div class="font-bold text-amber-950">
                    Koreksi SKU / Batch Item: {editingItem.productName}
                  </div>
                  <div class="text-[10px] text-amber-800">
                    Qty ({editingItem.qty} {editingItem.unit}), Harga Beli ({formatRupiah(editingItem.hna)}), &amp; Grand Total hutang PBF tetap dikunci.
                  </div>
                </div>
                <button
                  type="button"
                  onclick={() => (editingItem = null)}
                  class="text-amber-700 hover:text-amber-950 p-1 cursor-pointer"
                  aria-label="Batal Koreksi"
                >
                  <X class="w-4 h-4" />
                </button>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div class="sm:col-span-6">
                  <label for="corr-prod" class="font-bold text-slate-700 block mb-1 text-[11px]">
                    Produk (SKU) Tujuan Koreksi *
                  </label>
                  <SearchableSelect
                    id="corr-prod"
                    variant="white"
                    bind:value={newProductId}
                    searchPlaceholder="Cari produk yang sebenarnya diterima..."
                    options={selectableProducts.map((p) => ({
                      value: p.id,
                      label: p.name,
                      sublabel: `SKU: ${p.sku} • Satuan: ${p.baseUnit}`
                    }))}
                  />
                </div>
                <div class="sm:col-span-3">
                  <label for="corr-batch" class="font-bold text-slate-700 block mb-1 text-[11px]">No. Batch</label>
                  <input
                    id="corr-batch"
                    type="text"
                    bind:value={newBatchNo}
                    class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 font-mono text-xs uppercase"
                  />
                </div>
                <div class="sm:col-span-3">
                  <label for="corr-exp" class="font-bold text-slate-700 block mb-1 text-[11px]">Tanggal ED</label>
                  <input
                    id="corr-exp"
                    type="date"
                    bind:value={newExpiredDate}
                    class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 font-mono text-xs"
                  />
                </div>
                <div class="sm:col-span-12">
                  <label for="corr-notes" class="font-bold text-slate-700 block mb-1 text-[11px]">Alasan Audit Koreksi *</label>
                  <input
                    id="corr-notes"
                    type="text"
                    bind:value={correctionNotes}
                    placeholder="Contoh: Gudang keliru pilih SKU merk lain saat input faktur PBF"
                    class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div class="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onclick={() => (editingItem = null)}
                  disabled={isSavingCorrection}
                  class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 font-bold text-[11px] hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onclick={submitSkuCorrection}
                  disabled={isSavingCorrection}
                  class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Check class="w-3.5 h-3.5" />
                  <span>{isSavingCorrection ? "Menyimpan..." : "Simpan Koreksi SKU"}</span>
                </button>
              </div>
            </div>
          {/if}
        </div>
      {/if}

      {#if displayInvoice.payments && displayInvoice.payments.length > 0}
        <div class="space-y-1.5 text-xs">
          <div class="font-bold text-slate-800">Riwayat Bukti Pelunasan (RLH)</div>
          <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {#each displayInvoice.payments as pay}
              <div class="p-2.5 flex items-center justify-between">
                <div>
                  <div class="font-mono font-bold text-slate-800">{pay.paymentNumber}</div>
                  <div class="text-[10px] text-slate-500">{pay.paymentDate} • {pay.paymentMethod}</div>
                </div>
                <div class="font-mono font-bold text-emerald-700">{formatRupiah(pay.amountPaid)}</div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}
