<script lang="ts">
  import { Scale, X, CheckCircle2 } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import {
    formatRupiah,
    calculateStockDifference,
    generateAdjustmentNumber
  } from "@apoteku/core";
  import { getProductTotalStock, getReasonLabel, formatNowTimestamp } from "../utils";

  let {
    open = $bindable(false),
    products = [],
    initialProductId = "",
    selectedBranchId = "1",
    canAdjust = false,
    onSuccess
  }: {
    open?: boolean;
    products: any[];
    initialProductId?: string;
    selectedBranchId: string;
    canAdjust?: boolean;
    onSuccess: (res: {
      docNumber: string;
      product: any;
      batch: any;
      actQty: number;
      diffQty: number;
      newTotalStock: number;
      reasonText: string;
      reasonType: "DAMAGED" | "EXPIRED" | "DISCREPANCY" | "STOCK_OPNAME";
      nowStr: string;
      cost: number;
    }) => Promise<void>;
  } = $props();

  let opnameProductId = $state("");
  let opnameBatchId = $state("");
  let opnameActualQty = $state<number>(0);
  let opnameReasonType = $state<"DAMAGED" | "EXPIRED" | "DISCREPANCY" | "STOCK_OPNAME">("DAMAGED");
  let opnameNotes = $state("");
  let isSavingOpname = $state(false);

  let selectedOpnameProduct = $derived(
    products.find((p) => p.id === opnameProductId) || products[0]
  );
  let productSystemStock = $derived(getProductTotalStock(selectedOpnameProduct));
  let isDeficitProduct = $derived(productSystemStock < 0);
  let selectedOpnameBatch = $derived(
    selectedOpnameProduct?.batches?.find((b: any) => b.id === opnameBatchId) ||
      selectedOpnameProduct?.batches?.[0] || {
        id: `batch-${selectedOpnameProduct?.id || 'default'}`,
        batchNumber: "NON-BATCH",
        expiryDate: "",
        stock: productSystemStock,
        buyPrice: selectedOpnameProduct?.referenceBuyPriceBase || 500
      }
  );
  let singleSystemQty = $derived(
    selectedOpnameBatch?.batchNumber === "PENDING-RECON" || isDeficitProduct
      ? productSystemStock
      : Number(selectedOpnameBatch?.stock ?? 0)
  );
  let singleDiffQty = $derived((opnameActualQty ?? 0) - singleSystemQty);
  let singleCostPerUnit = $derived(
    Number(selectedOpnameBatch?.buyPrice || selectedOpnameProduct?.referenceBuyPriceBase || 500)
  );
  let singleValueDiff = $derived(singleDiffQty * singleCostPerUnit);

  $effect(() => {
    if (open) {
      const targetProd = products.find((p) => p.id === initialProductId) || products[0];
      if (targetProd) {
        opnameProductId = targetProd.id;
        opnameBatchId = targetProd.batches?.[0]?.id || "";
        const sysTot = getProductTotalStock(targetProd);
        const batchStock = Number(targetProd.batches?.[0]?.stock ?? sysTot);
        opnameActualQty = Math.max(0, sysTot < 0 ? 0 : batchStock);
        opnameReasonType = sysTot < 0 ? "DISCREPANCY" : "DAMAGED";
      } else {
        opnameReasonType = "DAMAGED";
      }
      opnameNotes = "";
    }
  });

  function handleOpnameProductChange(newProdId: string) {
    opnameProductId = newProdId;
    const prod = products.find((p) => p.id === newProdId);
    opnameBatchId = prod?.batches?.[0]?.id || "";
    const sysTot = getProductTotalStock(prod);
    opnameActualQty = Math.max(0, sysTot < 0 ? 0 : Number(prod?.batches?.[0]?.stock ?? 0));
    if (sysTot < 0) opnameReasonType = "DISCREPANCY";
  }

  function handleOpnameBatchChange(newBatchId: string) {
    opnameBatchId = newBatchId;
    const batch = selectedOpnameProduct?.batches?.find((b: any) => b.id === newBatchId);
    const stockVal = Number(batch?.stock ?? 0);
    opnameActualQty = Math.max(0, stockVal);
  }

  async function submitStockOpname() {
    if (!canAdjust) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang khusus untuk menyimpan Adjust stok.");
      return;
    }
    if (!selectedOpnameProduct) {
      alertStore.danger("Peringatan", "Pilih obat yang ingin disesuaikan.");
      return;
    }

    const batch = selectedOpnameBatch || {
      id: `batch-${selectedOpnameProduct.id}`,
      batchNumber: "NON-BATCH",
      expiryDate: "",
      stock: singleSystemQty,
      buyPrice: selectedOpnameProduct.referenceBuyPriceBase || 500
    };

    const nowStr = formatNowTimestamp();
    const docNumber = generateAdjustmentNumber();
    const sysQty = Number(singleSystemQty ?? 0);
    const actQty = Math.max(0, Number(opnameActualQty) || 0);
    const cost = Number(singleCostPerUnit || 500);
    const discrepancy = calculateStockDifference(sysQty, actQty, cost);
    const diffQty = discrepancy.differenceQty;
    const isPlaceholderBatch = batch.batchNumber === "PENDING-RECON" || String(batch.id || "").startsWith("deficit-");
    const cleanBatchId = isPlaceholderBatch ? "" : batch.id;
    const cleanBatchNo = isPlaceholderBatch ? "NON-BATCH" : batch.batchNumber;
    const reasonText =
      opnameNotes.trim() ||
      (sysQty < 0
        ? `Rekonsiliasi stok minus via Adjust: Fisik ${actQty}, Sistem ${sysQty}`
        : `Penyesuaian Fisik: ${actQty}, Sistem: ${sysQty}`);

    isSavingOpname = true;
    try {
      const res = await api.inventory.recordOpname({
        branchId: selectedBranchId,
        adjustmentNumber: docNumber,
        status: "COMMITTED",
        reason: `${getReasonLabel(opnameReasonType)}: ${reasonText}`,
        reasonType: opnameReasonType,
        items: [
          {
            productId: selectedOpnameProduct.id,
            productName: selectedOpnameProduct.name,
            batchId: cleanBatchId,
            batchNo: cleanBatchNo,
            systemQty: sysQty,
            actualQty: actQty,
            differenceQty: diffQty,
            costPerUnit: cost,
            notes: reasonText
          }
        ]
      });

      if (res && res.success === false) {
        throw new Error(res.error || res.message || "Gagal menyesuaikan stok");
      }

      batch.stock = actQty;
      const newTotalProductStock = getProductTotalStock(selectedOpnameProduct);

      await onSuccess({
        docNumber,
        product: selectedOpnameProduct,
        batch,
        actQty,
        diffQty,
        newTotalStock: newTotalProductStock,
        reasonText,
        reasonType: opnameReasonType,
        nowStr,
        cost
      });

      open = false;
    } catch (e: any) {
      alertStore.danger("Gagal Menyesuaikan Stok", e.message);
    } finally {
      isSavingOpname = false;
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
        <div>
          <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Scale class="w-5 h-5 text-amber-600" />
            <div class="flex flex-col">
              <span class="flex items-center gap-2">
                Adjust Stok Langsung<span class="hidden md:inline"> (Stock Adjustment)</span>
                <span class="px-1.5 py-0.2 rounded text-[9px] bg-amber-100 text-amber-800 font-bold border border-amber-200">COMMITTED</span>
              </span>
              <p class="text-[11px] text-slate-500">
                Koreksi langsung saldo fisik & kartu stok <span class="hidden md:inline">(khusus pengguna dengan izin khusus Adjust Stok)</span>
              </p>
            </div>
          </div>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- BODY: SINGLE ITEM ADJUSTMENT -->
      <div class="space-y-4 text-xs overflow-y-auto pr-1 no-scrollbar max-h-[70vh]">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label for="opname-prod" class="font-bold text-slate-700 block mb-1">Obat Disesuaikan</label>
            <SearchableSelect
              id="opname-prod"
              bind:value={opnameProductId}
              variant="default"
              searchPlaceholder="Cari nama obat, SKU, atau kandungan..."
              onchange={(val) => handleOpnameProductChange(val)}
              options={products.map((p) => {
                const tot = getProductTotalStock(p);
                return {
                  value: p.id,
                  label: p.name,
                  sublabel: `SKU: ${p.sku} • ${p.genericName || p.manufacturer || "-"}`,
                  badge: `${tot} ${p.baseUnit}`
                };
              })}
            />
          </div>

          <div>
            <label for="opname-batch" class="font-bold text-slate-700 block mb-1">Nomor Batch</label>
            <Select
              id="opname-batch"
              bind:value={opnameBatchId}
              onchange={(val) => handleOpnameBatchChange(val)}
              options={((selectedOpnameProduct?.batches && selectedOpnameProduct.batches.length > 0)
                ? selectedOpnameProduct.batches
                : [{
                    id: selectedOpnameBatch?.id || `batch-${selectedOpnameProduct?.id || 'default'}`,
                    batchNumber: selectedOpnameBatch?.batchNumber || "NON-BATCH",
                    expiryDate: selectedOpnameBatch?.expiryDate || "",
                    stock: selectedOpnameBatch?.stock ?? 0
                  }]).map((b: any) => ({
                value: b.id,
                label: `${b.batchNumber || "NON-BATCH"} • ED: ${b.expiryDate || "-"}`,
                sublabel: `ED: ${b.expiryDate || "-"}`,
                badge: `Sistem: ${b.stock}`
              }))}
            />
          </div>

          <div>
            <label for="opname-qty" class="font-bold text-slate-800 block mb-1">
              Qty Fisik Baru ({selectedOpnameProduct?.baseUnit || "Unit"})
            </label>
            <input
              id="opname-qty"
              type="number"
              min="0"
              bind:value={opnameActualQty}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:bg-white focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>

        <!-- Deficit Reconciliation Info Banner -->
        {#if isDeficitProduct}
          <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-[11px] leading-relaxed">
            <strong>Rekonsiliasi Stok Minus:</strong> Saldo sistem produk ini saat ini <strong>{productSystemStock} {selectedOpnameProduct?.baseUnit}</strong>. Menyimpan hasil hitung fisik (0 atau lebih) akan otomatis melunasi defisit dan menghapus item dari daftar Rekonsiliasi Stok Minus.
          </div>
        {/if}

        <!-- Discrepancy Preview Banner -->
        <div class="p-3.5 rounded-xl border {singleDiffQty < 0 ? 'bg-red-50/70 border-red-200' : singleDiffQty > 0 ? 'bg-blue-50/70 border-blue-200' : 'bg-emerald-50/70 border-emerald-200'}">
          <div class="flex items-center justify-between text-xs font-bold">
            <span class="text-slate-600">
              Saldo Sistem: <strong>{singleSystemQty} </strong> <span class="hidden md:inline">&rarr;</span> <span class="block md:inline">Fisik Baru: <strong>{opnameActualQty} </strong></span>
            </span>
            <span class="{singleDiffQty < 0 ? 'text-red-700' : singleDiffQty > 0 ? 'text-blue-700' : 'text-emerald-700'}">
              Selisih: {singleDiffQty > 0 ? `+${singleDiffQty}` : singleDiffQty} {selectedOpnameProduct?.baseUnit}
            </span>
          </div>
          <div class="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
            <span class="text-slate-600">
              HPP Batch ({selectedOpnameBatch?.batchNumber}): <strong class="block md:inline">{formatRupiah(singleCostPerUnit)}/{selectedOpnameProduct?.baseUnit}</strong>
            </span>
            <span class="font-bold {singleValueDiff < 0 ? 'text-red-700' : singleValueDiff > 0 ? 'text-blue-700' : 'text-emerald-700'}">
              Nilai: {singleValueDiff > 0 ? `+${formatRupiah(singleValueDiff)}` : formatRupiah(singleValueDiff)}
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="opname-reason-type" class="font-bold text-slate-700 block mb-1">Kategori Alasan</label>
            <Select
              id="opname-reason-type"
              bind:value={opnameReasonType}
              options={[
                { value: "DAMAGED", label: "Barang Rusak / Pecah Kemasan" },
                { value: "EXPIRED", label: "Barang Kadaluarsa (ED) Dibuang" },
                { value: "DISCREPANCY", label: "Koreksi Selisih Transaksi Kasir" },
                { value: "STOCK_OPNAME", label: "Penyesuaian Fisik Manual" }
              ]}
            />
          </div>
          <div>
            <label for="opname-notes" class="font-bold text-slate-700 block mb-1">Catatan Audit</label>
            <input
              id="opname-notes"
              type="text"
              bind:value={opnameNotes}
              placeholder="Contoh: Pecah saat penataan etalase..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
            />
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="border-t border-slate-100 pt-4 flex items-center justify-between gap-2">
        <span class="text-[11px] text-slate-500">
          <span class="hidden md:inline">Petugas:</span> <strong>{authStore.user?.username || "Petugas Apotek"}</strong>
        </span>
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => (open = false)}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={submitStockOpname}
            disabled={isSavingOpname}
            class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {#if isSavingOpname}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan Adjust...</span>
            {:else}
              <CheckCircle2 class="w-4 h-4 text-white" />
              Terapkan <span class="hidden md:inline"> Adjust Stok</span>
            {/if}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
