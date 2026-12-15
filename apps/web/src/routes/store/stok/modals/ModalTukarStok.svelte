<script lang="ts">
  import { ArrowLeftRight, X, CheckCircle2, AlertTriangle, ArrowRight } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import {
    calculateStockSwapValuation,
    formatRupiah,
    type StockSwapHppMode
  } from "@apoteku/core";
  import { getProductTotalStock } from "../utils";

  let {
    open = $bindable(false),
    products = [],
    initialTargetProductId = "",
    selectedBranchId = "1",
    canAdjust = true,
    onSuccess
  }: {
    open?: boolean;
    products: any[];
    initialTargetProductId?: string;
    selectedBranchId: string;
    canAdjust?: boolean;
    onSuccess: (res: any) => Promise<void>;
  } = $props();

  let targetProductId = $state("");
  let sourceProductId = $state("");
  let sourceBatchId = $state("");
  let swapQty = $state<number>(1);
  let swapNotes = $state("");
  let hppMode = $state<StockSwapHppMode>("TARGET");
  let isSubmitting = $state(false);

  let targetProduct = $derived(
    products.find((p) => p.id === targetProductId) || null
  );

  // Hanya tampilkan produk dengan stok positif (> 0) dan bukan produk tujuan sebagai sumber tukar
  let eligibleSourceProducts = $derived(
    products.filter((p) => p.id !== targetProductId && getProductTotalStock(p) > 0)
  );

  let sourceProduct = $derived(
    eligibleSourceProducts.find((p) => p.id === sourceProductId) || null
  );

  let sourcePositiveBatches = $derived.by(() => {
    if (!sourceProduct || !Array.isArray(sourceProduct.batches)) return [];
    return sourceProduct.batches.filter(
      (b: any) => Number(b.stock || 0) > 0 && b.batchNumber !== "PENDING-RECON"
    );
  });

  let selectedSourceBatch = $derived(
    sourcePositiveBatches.find((b: any) => b.id === sourceBatchId) || sourcePositiveBatches[0] || null
  );

  let maxAvailableQty = $derived(
    selectedSourceBatch
      ? Number(selectedSourceBatch.stock || 0)
      : sourceProduct
        ? Math.max(0, getProductTotalStock(sourceProduct))
        : 0
  );

  let targetCurrentStock = $derived(targetProduct ? getProductTotalStock(targetProduct) : 0);
  let sourceCurrentStock = $derived(sourceProduct ? getProductTotalStock(sourceProduct) : 0);
  let projectedSourceStock = $derived(Math.max(0, sourceCurrentStock - (Number(swapQty) || 0)));
  let projectedTargetStock = $derived(targetCurrentStock + (Number(swapQty) || 0));

  let sourceUnitHpp = $derived(
    Number(
      selectedSourceBatch?.buyPrice ||
        sourceProduct?.referenceBuyPriceBase ||
        sourceProduct?.buyPrice ||
        0
    )
  );
  let targetUnitHpp = $derived.by(() => {
    if (!targetProduct) return 0;
    const ref = Number(targetProduct.referenceBuyPriceBase || targetProduct.buyPrice || 0);
    if (ref > 0) return ref;
    const batchWithPrice = (targetProduct.batches || []).find(
      (b: any) => b.batchNumber !== "PENDING-RECON" && Number(b.buyPrice || 0) > 0
    );
    return Number(batchWithPrice?.buyPrice || 0);
  });

  let swapValuation = $derived(
    calculateStockSwapValuation({
      qtyBase: Number(swapQty || 0),
      sourceBuyPrice: sourceUnitHpp,
      targetBuyPrice: targetUnitHpp,
      hppMode
    })
  );

  $effect(() => {
    if (open) {
      const defTarget =
        products.find((p) => p.id === initialTargetProductId) ||
        products.find((p) => getProductTotalStock(p) < 0) ||
        products[0];
      targetProductId = defTarget?.id || "";
      sourceProductId = "";
      sourceBatchId = "";
      const defDeficit = defTarget ? Math.abs(Math.min(0, getProductTotalStock(defTarget))) : 1;
      swapQty = defDeficit > 0 ? defDeficit : 1;
      swapNotes = "";
      hppMode = "TARGET";
    }
  });

  function handleSourceProductChange(newSrcId: string) {
    sourceProductId = newSrcId;
    const prod = eligibleSourceProducts.find((p) => p.id === newSrcId);
    const posBatches = (prod?.batches || []).filter(
      (b: any) => Number(b.stock || 0) > 0 && b.batchNumber !== "PENDING-RECON"
    );
    sourceBatchId = posBatches[0]?.id || "";
    const avail = posBatches[0] ? Number(posBatches[0].stock || 0) : getProductTotalStock(prod);
    const needed = targetCurrentStock < 0 ? Math.abs(targetCurrentStock) : 1;
    swapQty = avail > 0 ? Math.min(needed, avail) : 1;
  }

  function handleSourceBatchChange(newBatchId: string) {
    sourceBatchId = newBatchId;
    const b = sourcePositiveBatches.find((item: any) => item.id === newBatchId);
    if (b && Number(swapQty) > Number(b.stock || 0)) {
      swapQty = Math.max(1, Number(b.stock || 0));
    }
  }

  async function submitStockSwap() {
    if (!canAdjust) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki izin melakukan Tukar Stok.");
      return;
    }
    if (!targetProduct || !sourceProduct) {
      alertStore.danger("Data Belum Lengkap", "Pilih produk tujuan (stok minus) dan produk sumber terlebih dahulu.");
      return;
    }
    if (targetProduct.id === sourceProduct.id) {
      alertStore.danger("Produk Tidak Valid", "Produk sumber dan produk tujuan tidak boleh sama.");
      return;
    }
    const qtyNum = Number(swapQty || 0);
    if (qtyNum <= 0 || qtyNum > maxAvailableQty) {
      alertStore.danger(
        "Jumlah Tidak Valid",
        `Jumlah tukar harus antara 1 hingga ${maxAvailableQty} ${sourceProduct.baseUnit}.`
      );
      return;
    }
    if (swapNotes.trim().length < 3) {
      alertStore.danger("Alasan Wajib Diisi", "Tuliskan alasan audit tukar stok (misal: salah pilih merk/SKU saat input pembelian).");
      return;
    }

    isSubmitting = true;
    try {
      const uuidPattern = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
      const validBatchId = selectedSourceBatch?.id && uuidPattern.test(selectedSourceBatch.id)
        ? selectedSourceBatch.id
        : null;

      const res = await api.inventory.executeStockSwap({
        branchId: selectedBranchId,
        sourceProductId: sourceProduct.id,
        sourceBatchId: validBatchId,
        targetProductId: targetProduct.id,
        qtyBase: qtyNum,
        notes: swapNotes.trim(),
        hppMode
      });

      if (!res?.success) {
        throw new Error(res?.error || "Gagal memproses tukar stok.");
      }

      alertStore.toast(
        res.message || `Tukar stok berhasil (${qtyNum} ${targetProduct.baseUnit}).`,
        "success",
        "Tukar Stok Selesai"
      );
      await onSuccess(res.data);
      open = false;
    } catch (err: any) {
      alertStore.danger("Gagal Tukar Stok", err.message || "Terjadi kesalahan saat memproses tukar stok.");
    } finally {
      isSubmitting = false;
    }
  }
</script>

{#if open && canAdjust}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div
      class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] flex flex-col"
    >
      <!-- Header -->
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2.5 text-slate-900">
          <div class="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
            <ArrowLeftRight class="w-5 h-5" />
          </div>
          <div>
            <h3 class="font-bold text-sm flex items-center gap-2">
              <span>Tukar Stok / Reklasifikasi Obat Identik</span>
              <span class="px-1.5 py-0.5 rounded text-[9px] bg-purple-100 text-purple-800 font-bold border border-purple-200">
                ATOMIC
              </span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pindahkan stok & batch dari obat yang salah input ke obat minus tanpa merusak nilai persediaan
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Body -->
      <div class="space-y-4 text-xs overflow-y-auto pr-1 no-scrollbar max-h-[70vh]">
        <!-- 1. Produk Tujuan (Penerima / Minus) -->
        <div>
          <label for="swap-target-prod" class="font-bold text-slate-700 block mb-1">
            1. Produk Tujuan (Stok Minus / Yang Seharusnya Masuk) <span class="text-rose-500">*</span>
          </label>
          <SearchableSelect
            id="swap-target-prod"
            bind:value={targetProductId}
            variant="default"
            searchPlaceholder="Cari obat yang mengalami stok minus..."
            options={products.map((p) => {
              const tot = getProductTotalStock(p);
              return {
                value: p.id,
                label: p.name,
                sublabel: `SKU: ${p.sku} • Satuan: ${p.baseUnit}`,
                badge: `${tot} ${p.baseUnit}`
              };
            })}
          />
        </div>

        <!-- 2. Produk Sumber (Yang Salah Input / Kelebihan) -->
        <div>
          <label for="swap-source-prod" class="font-bold text-slate-700 block mb-1">
            2. Produk Sumber (Obat Identik yang Salah Input / Kelebihan) <span class="text-rose-500">*</span>
          </label>
          <SearchableSelect
            id="swap-source-prod"
            bind:value={sourceProductId}
            variant="default"
            placeholder="Pilih produk sumber yang memiliki stok > 0..."
            searchPlaceholder="Cari obat sumber dengan stok tersedia..."
            onchange={(val) => handleSourceProductChange(val)}
            options={eligibleSourceProducts.map((p) => {
              const tot = getProductTotalStock(p);
              return {
                value: p.id,
                label: p.name,
                sublabel: `SKU: ${p.sku} • Satuan: ${p.baseUnit}`,
                badge: `${tot} ${p.baseUnit}`
              };
            })}
          />
        </div>

        <!-- 3. Batch Sumber & Jumlah -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="swap-source-batch" class="font-bold text-slate-700 block mb-1">
              Batch Sumber (Mewarisi Batch/ED & HPP)
            </label>
            <Select
              id="swap-source-batch"
              bind:value={sourceBatchId}
              disabled={!sourceProduct || sourcePositiveBatches.length === 0}
              onchange={(val) => handleSourceBatchChange(String(val))}
              placeholder={sourceProduct ? "Stok Non-Batch / Default" : "Pilih produk sumber dulu..."}
              options={sourcePositiveBatches.map((b: any) => ({
                value: b.id,
                label: b.batchNumber,
                sublabel: `ED: ${b.expiryDate} • HPP: ${formatRupiah(Number(b.buyPrice || 0))}`,
                badge: `${b.stock} ${sourceProduct?.baseUnit || ""}`
              }))}
            />
          </div>

          <div>
            <label for="swap-qty" class="font-bold text-slate-700 block mb-1">
              Jumlah Dipindahkan ({targetProduct?.baseUnit || "Satuan Dasar"}) <span class="text-rose-500">*</span>
            </label>
            <input
              id="swap-qty"
              type="number"
              min="1"
              max={maxAvailableQty || undefined}
              step="1"
              bind:value={swapQty}
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-800 focus:bg-white focus:border-purple-500 focus:outline-none"
            />
            {#if sourceProduct}
              <p class="text-[10px] text-slate-500 mt-1">
                Maksimal tersedia di batch sumber: <strong class="text-slate-700">{maxAvailableQty} {sourceProduct.baseUnit}</strong>
              </p>
            {/if}
          </div>
        </div>

        <!-- 4. Mode HPP & Varian Nilai -->
        {#if sourceProduct && targetProduct}
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-700">Acuan Nilai HPP Stok Masuk (Tujuan)</span>
              <span class="text-[10px] text-slate-500 font-mono">
                Sumber: {formatRupiah(sourceUnitHpp)} vs Tujuan: {formatRupiah(targetUnitHpp)}
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onclick={() => (hppMode = "TARGET")}
                disabled={targetUnitHpp <= 0}
                class="p-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed {swapValuation.hppMode === 'TARGET' ? 'border-purple-500 bg-purple-50/70 ring-1 ring-purple-200' : 'border-slate-200 bg-white hover:border-slate-300'}"
              >
                <div class="font-bold text-slate-800 text-[11px]">
                  Pakai HPP Tujuan ({formatRupiah(targetUnitHpp > 0 ? targetUnitHpp : sourceUnitHpp)})
                </div>
                <div class="text-[10px] text-slate-500 mt-0.5">
                  Stok tujuan bernilai HPP asli obat tujuan; selisih dicatat sebagai varian HPP
                </div>
              </button>

              <button
                type="button"
                onclick={() => (hppMode = "SOURCE")}
                class="p-2.5 rounded-xl border text-left transition-all cursor-pointer {swapValuation.hppMode === 'SOURCE' ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-200' : 'border-slate-200 bg-white hover:border-slate-300'}"
              >
                <div class="font-bold text-slate-800 text-[11px]">
                  Warisi HPP Sumber ({formatRupiah(sourceUnitHpp)})
                </div>
                <div class="text-[10px] text-slate-500 mt-0.5">
                  Khusus salah scan kasir / obat setara (nol varian HPP)
                </div>
              </button>
            </div>

            {#if swapValuation.varianceValue !== 0}
              <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[10px] flex items-center justify-between gap-2">
                <span>Selisih Reklasifikasi HPP ({swapQty || 0} unit):</span>
                <strong class="font-mono">
                  {swapValuation.varianceValue > 0 ? "+" : ""}{formatRupiah(swapValuation.varianceValue)}
                </strong>
              </div>
            {/if}
          </div>
        {/if}

        <!-- 5. Catatan Audit -->
        <div>
          <label for="swap-notes" class="font-bold text-slate-700 block mb-1">
            Alasan / Catatan Audit <span class="text-rose-500">*</span>
          </label>
          <textarea
            id="swap-notes"
            rows="2"
            bind:value={swapNotes}
            placeholder="Contoh: Salah pilih merk generik saat input faktur PBF #INV-2026-001"
            class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:border-purple-500 focus:outline-none"
          ></textarea>
        </div>

        <!-- Preview Dampak Before -> After -->
        {#if sourceProduct && targetProduct}
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div class="text-[10px] font-black uppercase tracking-wider text-slate-500">
              Simulasi Dampak Saldo (Double-Entry)
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div class="p-2.5 rounded-lg bg-white border border-slate-200">
                <div class="text-[10px] font-bold text-slate-400 uppercase">Sumber (Keluar -{swapQty || 0})</div>
                <div class="font-bold text-slate-800 truncate mt-0.5">{sourceProduct.name}</div>
                <div class="flex items-center gap-1.5 font-mono text-xs mt-1">
                  <span class="text-slate-500">{sourceCurrentStock}</span>
                  <ArrowRight class="w-3 h-3 text-slate-400" />
                  <span class="font-black text-amber-700">{projectedSourceStock} {sourceProduct.baseUnit}</span>
                </div>
              </div>

              <div class="p-2.5 rounded-lg bg-white border border-purple-200">
                <div class="text-[10px] font-bold text-purple-600 uppercase">Tujuan (Masuk +{swapQty || 0})</div>
                <div class="font-bold text-slate-800 truncate mt-0.5">{targetProduct.name}</div>
                <div class="flex items-center gap-1.5 font-mono text-xs mt-1">
                  <span class="{targetCurrentStock < 0 ? 'text-rose-600 font-bold' : 'text-slate-500'}">{targetCurrentStock}</span>
                  <ArrowRight class="w-3 h-3 text-slate-400" />
                  <span class="font-black {projectedTargetStock < 0 ? 'text-rose-600' : 'text-emerald-700'}">
                    {projectedTargetStock} {targetProduct.baseUnit}
                  </span>
                </div>
              </div>
            </div>

            {#if sourceProduct.baseUnit !== targetProduct.baseUnit}
              <div class="flex items-start gap-1.5 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Perhatian: Satuan dasar berbeda ({sourceProduct.baseUnit} vs {targetProduct.baseUnit}). Pastikan rasio jumlah sudah setara sebelum menyimpan.
                </span>
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <!-- Footer -->
      <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (open = false)}
          disabled={isSubmitting}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={submitStockSwap}
          disabled={isSubmitting || !sourceProduct || !targetProduct || (Number(swapQty) || 0) <= 0}
          class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
        >
          <CheckCircle2 class="w-4 h-4" />
          <span>{isSubmitting ? "Memproses..." : "Simpan Tukar Stok"}</span>
        </button>
      </div>
    </div>
  </div>
{/if}
