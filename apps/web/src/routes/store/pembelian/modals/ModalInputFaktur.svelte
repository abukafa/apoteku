<script lang="ts">
  import { FileText, X, CheckCircle2, AlertCircle, Info, BanIcon, Store } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { api } from "$lib/services/api";
  import { calculateInvoiceLineNet, calculatePriceGrowthFromCatalog } from "@apoteku/core";
  import type { InvoiceItemRow, PurchaseOrderRecord } from "../types";
  import { resolveInvoiceUnitMeta, calcRowSubtotal, prepareInvoiceItemsFromSp } from "../utils";
  import InvoiceItemsTable from "../components/InvoiceItemsTable.svelte";
  import InvoiceCatalogUpdateBar from "../components/InvoiceCatalogUpdateBar.svelte";
  import PendingSpPicker from "../components/PendingSpPicker.svelte";
  import InvoiceTotalsSummary from "../components/InvoiceTotalsSummary.svelte";

  let {
    open = $bindable(false),
    branches = [],
    suppliers = [],
    products = [],
    purchaseOrders = [],
    pendingPurchaseOrders = [],
    selectedBranchId = "1",
    prefillSp = null,
    canReceiveInvoice = true,
    onSuccess
  }: {
    open: boolean;
    branches: any[];
    suppliers: any[];
    products: any[];
    purchaseOrders: PurchaseOrderRecord[];
    pendingPurchaseOrders: PurchaseOrderRecord[];
    selectedBranchId: string;
    prefillSp?: PurchaseOrderRecord | null;
    canReceiveInvoice?: boolean;
    onSuccess?: () => Promise<void>;
  } = $props();

  let newInvoiceNumber = $state("");
  let newInvoicePoNumber = $state("NONE");
  let newInvoiceSupplier = $state("");
  let newInvoiceDate = $state(new Date().toISOString().slice(0, 10));
  let newInvoiceDueDate = $state("");
  let newInvoiceBranchId = $state("");
  let newInvoiceTaxIncluded = $state(true);
  let updateSalePriceByMargin = $state(false);
  let isSavingInvoice = $state(false);

  let fulfilledSpItemsCount = $state(0);
  let showAllSpItems = $state(false);
  let currentSelectedSpRawItems = $state<any[]>([]);

  let newInvoiceItems = $state<InvoiceItemRow[]>([
    {
      productId: "",
      productName: "",
      batchNo: "",
      expiredDate: "",
      unit: "BOX",
      qty: 1,
      hna: 15000,
      growPrice: 0,
      updateCatalogHna: false,
      updateCatalogHnaTouched: false,
      disc1: 0,
      disc2: 0,
      isRejected: false,
      discrepancyReason: "",
      showDiscrepancyMenu: false
    }
  ]);

  // Sync default branch & supplier
  $effect(() => {
    if (open) {
      if (!newInvoiceBranchId) {
        newInvoiceBranchId = selectedBranchId !== "ALL" ? selectedBranchId : (branches[0]?.id || "1");
      }
      if (!newInvoiceSupplier && suppliers.length > 0) {
        newInvoiceSupplier = suppliers[0].name;
        updateDueDateFromSupplier(suppliers[0].name, newInvoiceDate);
      }
      if (!newInvoiceNumber) {
        newInvoiceNumber = `FP-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
      }
      if (prefillSp) {
        selectSpForInvoice(prefillSp);
      }
    }
  });

  function updateDueDateFromSupplier(supplierName: string, invDate: string) {
    const sup = suppliers.find((s) => s.name === supplierName);
    const topDays = sup?.topDays ?? 30;
    const baseTime = invDate ? new Date(invDate).getTime() : Date.now();
    if (!Number.isNaN(baseTime)) {
      newInvoiceDueDate = new Date(baseTime + topDays * 86400000)
        .toISOString()
        .split("T")[0];
    }
  }

  function resolveItemUnitMeta(productIdOrName: string, unitName?: string) {
    return resolveInvoiceUnitMeta(products, productIdOrName, unitName);
  }

  let invoiceSubtotalBruto = $derived(
    newInvoiceItems
      .filter((it) => !it.isRejected && (it.qty || 0) > 0)
      .reduce((acc, it) => acc + (it.qty || 0) * (it.hna || 0), 0)
  );

  let invoiceTotalNetto = $derived(
    newInvoiceItems
      .filter((it) => !it.isRejected && (it.qty || 0) > 0)
      .reduce((acc, it) => acc + calcRowSubtotal(it), 0)
  );

  let invoiceTotalDiscount = $derived(invoiceSubtotalBruto - invoiceTotalNetto);
  let invoiceTaxAmount = $derived(newInvoiceTaxIncluded ? Math.round(invoiceTotalNetto * 0.11) : 0);
  let invoiceGrandTotal = $derived(invoiceTotalNetto + invoiceTaxAmount);

  let invoiceConsignmentWarning = $derived.by(() => {
    const sup = suppliers.find((s) => s.name === newInvoiceSupplier);
    const consignProd = newInvoiceItems.find((it) => {
      const p = products.find((pr) => pr.id === it.productId || pr.name === it.productName);
      return p?.isConsignment;
    });

    if (sup?.isConsignment && consignProd) {
      return `Distributor "${newInvoiceSupplier}" dan obat terpilih berstatus Konsinyasi. Jika transaksi ini adalah titip jual (Bagi Hasil), disarankan menggunakan menu "Konsinyasi Masuk" agar otomatis terekonsiliasi dengan penjualan POS kasir.`;
    }
    if (sup?.isConsignment) {
      return `Distributor "${newInvoiceSupplier}" terdaftar sebagai PBF Konsinyasi. Pastikan barang ini merupakan faktur reguler (kredit hutang baku) dan bukan titip jual konsinyasi.`;
    }
    if (consignProd) {
      return `Obat "${consignProd.productName}" ditandai sebagai produk konsinyasi. Jika dibeli putus dengan faktur tempo/tunai, stok akan bertambah ke persediaan umum apotek.`;
    }
    return null;
  });

  function loadSpItemsIntoInvoice(itemsToLoad: any[], includeFulfilled = false) {
    const res = prepareInvoiceItemsFromSp(itemsToLoad, products, includeFulfilled);
    newInvoiceItems = res.items;
    fulfilledSpItemsCount = res.fulfilledCount;
  }

  async function selectSpForInvoice(sp: PurchaseOrderRecord) {
    newInvoiceBranchId = sp.branchId || selectedBranchId;
    newInvoicePoNumber = sp.orderNumber;
    newInvoiceSupplier = sp.supplierName;
    updateDueDateFromSupplier(sp.supplierName, newInvoiceDate);

    let itemsToLoad = sp.items || [];
    if (itemsToLoad.length === 0) {
      try {
        const detailRes = await api.erp.getPurchaseOrderById(sp.id);
        if (detailRes?.success && Array.isArray(detailRes.data?.items)) {
          itemsToLoad = detailRes.data.items;
        }
      } catch (_) {}
    }

    currentSelectedSpRawItems = itemsToLoad;
    showAllSpItems = false;
    loadSpItemsIntoInvoice(itemsToLoad, false);
  }

  function resetInvoiceToDirectPurchase() {
    newInvoicePoNumber = "NONE";
    fulfilledSpItemsCount = 0;
    showAllSpItems = false;
    currentSelectedSpRawItems = [];
    const res = prepareInvoiceItemsFromSp([], products);
    newInvoiceItems = res.items;
    updateSalePriceByMargin = false;
  }

  async function handleSaveNewInvoice() {
    if (!canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencatat faktur pembelian (purchase:invoice:receive).");
      return;
    }
    if (!newInvoiceNumber.trim()) {
      alertStore.warning("Validasi Faktur", "Nomor faktur dari supplier/PBF wajib diisi.");
      return;
    }
    if (newInvoiceItems.length === 0) {
      alertStore.warning("Item Faktur Kosong", "Tambahkan minimal 1 baris item obat pada faktur pembelian.");
      return;
    }

    const acceptedItems = newInvoiceItems.filter((it) => !it.isRejected && (it.qty || 0) > 0);
    if (acceptedItems.length === 0) {
      alertStore.warning(
        "Tidak Ada Barang Diterima",
        "Seluruh item berstatus ditolak / berjumlah 0. Faktur tidak dapat disimpan tanpa ada fisik barang yang diterima."
      );
      return;
    }

    const supplierObj = suppliers.find((s) => s.name === newInvoiceSupplier) || suppliers[0];
    const selectedPo = purchaseOrders.find((p) => p.orderNumber === newInvoicePoNumber);

    isSavingInvoice = true;
    try {
      const payload = {
        branchId: newInvoiceBranchId,
        supplierId: supplierObj?.id,
        supplierName: newInvoiceSupplier,
        invoiceNumber: newInvoiceNumber.trim().toUpperCase(),
        invoiceDate: newInvoiceDate,
        dueDate: newInvoiceDueDate,
        isCredit: true,
        subtotal: invoiceSubtotalBruto,
        discountAmount: invoiceTotalDiscount,
        taxAmount: invoiceTaxAmount,
        grandTotal: invoiceGrandTotal,
        purchaseOrderId: selectedPo?.id,
        poNumber: newInvoicePoNumber !== "NONE" ? newInvoicePoNumber : undefined,
        updateSalePriceByMargin:
          updateSalePriceByMargin &&
          newInvoiceItems.some((it) => !it.isRejected && (it.qty || 0) > 0 && Boolean(it.updateCatalogHna)),
        items: newInvoiceItems.map((item) => {
          const meta = resolveItemUnitMeta(item.productId || item.productName, item.unit);
          const factor = Math.max(1, Number(item.conversionFactor || meta.factor || 1));
          const finalQty = item.isRejected ? 0 : Number(item.qty || 0);
          const growth = calculatePriceGrowthFromCatalog(meta.buyPrice, item.hna || 0, item.disc1 || 0, item.disc2 || 0);
          return {
            poItemId: item.poItemId,
            productId: item.productId,
            productName: item.productName,
            batchNo: (item.batchNo || "").trim().toUpperCase(),
            expiredDate: (item.expiredDate || "").trim(),
            unitName: item.unit,
            conversionFactor: factor,
            qty: finalQty,
            qtyBase: finalQty * factor,
            buyPrice: item.hna,
            growPrice: growth.growPrice,
            priceGrowthAmount: growth.growPrice,
            updateCatalogHna: Boolean(item.updateCatalogHna),
            discountPercent: item.disc1,
            discount2Percent: item.disc2 || 0,
            discountAmount: calculateInvoiceLineNet(item.qty || 0, item.hna || 0, item.disc1 || 0, item.disc2 || 0).discountAmount,
            subtotal: calcRowSubtotal(item),
            qtyOrdered: item.qtyOrdered,
            discrepancyReason: item.discrepancyReason,
            isRejected: Boolean(item.isRejected)
          };
        })
      };

      const res = await api.erp.createPurchase(payload);

      if (res?.success) {
        alertStore.success(
          "Faktur Berhasil Disimpan",
          res.message || `Faktur ${payload.invoiceNumber} berhasil dicatat dan stok gudang otomatis bertambah.`
        );
        open = false;
        newInvoiceNumber = "";
        newInvoicePoNumber = "NONE";
        updateSalePriceByMargin = false;
        if (onSuccess) await onSuccess();
      } else {
        alertStore.danger("Gagal Menyimpan Faktur", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger(
        "Gagal Menyimpan Faktur",
        err?.message || "Terjadi kesalahan sistem saat menyimpan faktur pembelian."
      );
    } finally {
      isSavingInvoice = false;
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-7xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] flex flex-col">
      <!-- HEADER -->
      <div class="flex items-center justify-between border-b border-slate-100 pb-3 flex-shrink-0">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <FileText class="w-5 h-5 text-brand-blue" />
          <span>Input Faktur Pembelian PBF Masuk</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- BODY SCROLLABLE -->
      <div class="flex-1 overflow-y-auto space-y-4 pr-1 text-xs scrollbar-minimalist">
        <!-- LIST SURAT PESANAN (SP) YANG BELUM DITERIMA -->
        <PendingSpPicker
          {pendingPurchaseOrders}
          selectedPoNumber={newInvoicePoNumber}
          loadedItemsCount={newInvoiceItems.length}
          {fulfilledSpItemsCount}
          {showAllSpItems}
          rawItemsCount={currentSelectedSpRawItems.length}
          onSelectSp={(sp) => selectSpForInvoice(sp)}
          onToggleShowAll={() => {
            showAllSpItems = !showAllSpItems;
            loadSpItemsIntoInvoice(currentSelectedSpRawItems, showAllSpItems);
          }}
          onResetDirect={resetInvoiceToDirectPurchase}
        />

        <!-- HEADER FAKTUR -->
        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
          <div class="sm:col-span-2">
            <label for="inv-supplier" class="font-bold text-slate-700 block mb-1">Distributor / PBF</label>
            <SearchableSelect
              id="inv-supplier"
              variant="default"
              bind:value={newInvoiceSupplier}
              onchange={(val) => updateDueDateFromSupplier(val, newInvoiceDate)}
              searchPlaceholder="Cari distributor PBF..."
              options={suppliers.map((s) => ({
                value: s.name,
                label: s.name,
                sublabel: `${s.code} • TOP ${s.topDays} Hari${s.isConsignment ? " • [Konsinyasi]" : ""}`
              }))}
            />
          </div>
          <div>
            <label for="inv-sp-ref" class="font-bold text-slate-700 block mb-1">Referensi SP</label>
            <Select
              id="inv-sp-ref"
              value={newInvoicePoNumber}
              onchange={(val) => {
                if (val === "NONE") {
                  resetInvoiceToDirectPurchase();
                } else {
                  const sp = purchaseOrders.find((p) => p.orderNumber === val);
                  if (sp) selectSpForInvoice(sp);
                }
              }}
              options={[
                { value: "NONE", label: "Tanpa Referensi SP (Faktur Bebas)" },
                ...purchaseOrders.map((sp) => ({
                  value: sp.orderNumber,
                  label: `${sp.orderNumber} (${sp.orderType} - ${sp.status})`
                }))
              ]}
            />
          </div>
          <div>
            <label for="inv-no" class="font-bold text-slate-700 block mb-1">Nomor Faktur</label>
            <input
              id="inv-no"
              type="text"
              bind:value={newInvoiceNumber}
              placeholder="FP-..."
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            {#if authStore.canSelectBranch}
              <label for="inv-branch" class="font-bold text-slate-700 block mb-1">Cabang Penerima</label>
              <Select
                id="inv-branch"
                value={newInvoiceBranchId}
                onchange={(val) => (newInvoiceBranchId = val)}
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
              />
            {:else}
              <span class="font-bold text-slate-700 block mb-1">Cabang Penerima</span>
              <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
                <Store class="w-4 h-4 text-brand-blue" />
                <span>{authStore.user?.branchName || branches.find((b) => b.id === newInvoiceBranchId)?.name || "Cabang Utama"}</span>
              </div>
            {/if}
          </div>
          <div>
            <label for="inv-date" class="font-bold text-slate-700 block mb-1">Tanggal Faktur</label>
            <input
              id="inv-date"
              type="date"
              bind:value={newInvoiceDate}
              onchange={() => updateDueDateFromSupplier(newInvoiceSupplier, newInvoiceDate)}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label for="inv-due" class="font-bold text-slate-700 block mb-1">Jatuh Tempo (TOP)</label>
            <input
              id="inv-due"
              type="date"
              bind:value={newInvoiceDueDate}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono text-brand-red-600 font-bold"
            />
          </div>
          <div class="flex items-center gap-2 pt-6">
            <input
              type="checkbox"
              id="inv-tax"
              bind:checked={newInvoiceTaxIncluded}
              class="rounded text-brand-blue focus:ring-brand-blue"
            />
            <label for="inv-tax" class="font-bold text-slate-700 select-none cursor-pointer">
              PPN 11% (Faktur Pajak)
            </label>
          </div>
        </div>

        <!-- PERINGATAN KONSINYASI JIKA ADA ITEM/VENDOR KONSINYASI -->
        {#if invoiceConsignmentWarning}
          <div class="p-3 rounded-xl bg-purple-50 border border-purple-200 text-[11px] text-purple-900 flex items-start gap-2.5">
            <AlertCircle class="w-4 h-4 text-purple-600 flex-shrink-0 mt-0.5" />
            <div class="flex-1">{invoiceConsignmentWarning}</div>
          </div>
        {/if}

        <!-- PANDUAN PENJELASAN MODE PEMBELIAN -->
        {#if newInvoicePoNumber === "NONE"}
          <div class="p-3 rounded-xl bg-amber-50/80 border border-amber-200/90 text-[11px] text-amber-900 flex items-start gap-2.5">
            <Info class="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <span class="font-bold">Mode Non-SP:</span> Digunakan untuk <strong>Pembelian Darurat (CITO)</strong> langsung secara tunai/bon, Pengadaan yang tidak mensyaratkan SP BPOM, atau input faktur manual/arsip lama.
            </div>
          </div>
        {:else}
          <div class="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/90 text-[11px] text-emerald-900 flex items-start gap-2.5">
            <CheckCircle2 class="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            <div class="flex-1">
              <span class="font-bold">Berdasarkan SP:</span> Memverifikasi fisik obat. Jika ada barang rusak, kadaluarsa dekat, atau kosong di PBF, gunakan tombol <span class="font-bold text-brand-red-600 px-1 py-0.5 rounded"><BanIcon class="w-3.5 h-3.5 inline" /></span> agar tidak tercatat hutang dan terekonsiliasi.
            </div>
          </div>
        {/if}

        <!-- MULTI-ITEM GRID TABLE (MODULAR COMPONENT) -->
        <InvoiceItemsTable
          bind:items={newInvoiceItems}
          {products}
          poNumber={newInvoicePoNumber}
        />

        <!-- BAR SINKRONISASI HNA & PENYESUAIAN HJA KATALOG -->
        <InvoiceCatalogUpdateBar
          bind:items={newInvoiceItems}
          bind:updateSalePriceByMargin
        />

        <!-- TOTALS BREAKDOWN -->
        <InvoiceTotalsSummary
          subtotalBruto={invoiceSubtotalBruto}
          totalDiscount={invoiceTotalDiscount}
          bind:taxIncluded={newInvoiceTaxIncluded}
          taxAmount={invoiceTaxAmount}
          grandTotal={invoiceGrandTotal}
        />
      </div>

      <!-- FOOTER -->
      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSaveNewInvoice}
          disabled={isSavingInvoice}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if isSavingInvoice}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Menyimpan & Menambah Stok...</span>
          {:else}
            <span>Simpan Faktur</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
