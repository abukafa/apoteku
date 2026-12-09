<script lang="ts">
  import { onMount, tick } from "svelte";
  import { portal } from "$lib/actions/portal";
  import { formatRupiah } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { api } from "$lib/services/api";
  import Select from "$lib/components/ui/Select.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import {
    X,
    RotateCcw,
    Search,
    Plus,
    Trash2,
    AlertTriangle,
    CheckCircle2,
    Package,
    ShoppingCart,
    DollarSign,
    Check,
    Printer,
    QrCode,
    CreditCard,
    ArrowRight,
    RefreshCw,
    Clock,
    FileText
  } from "lucide-svelte";
    import NumberInput from "../ui/NumberInput.svelte";

  interface ReplacementItem {
    id: string;
    productId: string;
    productName: string;
    sku?: string;
    drugClass?: string;
    batchNo?: string;
    qty: number;
    unit: string;
    unitPrice: number;
    subtotal: number;
    availableUnits?: Array<{
      unitName: string;
      conversionFactor: number;
      price: number;
    }>;
  }

  interface Props {
    isOpen: boolean;
    branchId?: string;
    onclose: () => void;
    onsuccess?: (data: any) => void;
  }

  let { isOpen = $bindable(false), branchId, onclose, onsuccess }: Props = $props();

  // Active Effective Branch
  let effectiveBranchId = $derived(
    branchId || authStore.user?.branchId || "01931818-8000-7000-8000-000000000004"
  );

  // Data Sources
  let branchProducts = $state<any[]>([]);
  let salesInvoices = $state<any[]>([]);
  let activeShift = $state<any | null>(null);
  let isLoadingData = $state(false);
  let isSubmitting = $state(false);

  // Return Source State
  let invoiceMode = $state<"INVOICE" | "MANUAL">("INVOICE");
  let selectedInvoiceNo = $state("");
  let customerName = $state("");
  let selectedReturnProductId = $state("");
  let selectedReturnProductName = $state("");
  let returnBatchNo = $state("");
  let returnQty = $state(1);
  let returnUnit = $state("STRIP");
  let returnUnitPrice = $state(0);
  let stockDisposition = $state<"LAYAK_JUAL" | "KARANTINA">("LAYAK_JUAL");
  let compensationType = $state<"REFUND_TUNAI" | "TUKAR_BARANG">("TUKAR_BARANG");
  let reasonCategory = $state("Salah Beli Obat");
  let reasonNotes = $state("");

  // Replacement Basket State (Persis POS)
  let replacementItems = $state<ReplacementItem[]>([]);
  let replSearchQuery = $state("");
  let showReplAutocomplete = $state(false);
  let selectedReplIndex = $state(0);
  let replSearchInputEl = $state<HTMLInputElement | null>(null);

  // Difference Payment State
  let paymentMethod = $state<"CASH" | "QRIS" | "TRANSFER" | "DEBIT">("CASH");
  let cashReceived = $state(0);

  // Success Result & Receipt Print Modal
  let completedReturnResult = $state<any | null>(null);
  let showReceiptPrintModal = $state(false);

  // Helper ekstraksi daftar satuan & harga resmi obat (Persis sistem POS)
  function getProductUnits(product: any): Array<{ unitName: string; conversionFactor: number; price: number }> {
    if (!product) return [];
    if (Array.isArray(product.units) && product.units.length > 0) {
      return product.units.map((u: any) => ({
        unitName: String(u.unitName || u.unit || product.baseUnit || "STRIP").trim().toUpperCase(),
        conversionFactor: Math.max(1, Number(u.conversionFactor || u.multiplier || 1)),
        price: Number(u.salePriceGeneral ?? u.prices?.general ?? u.price ?? product.salePrice ?? 0)
      }));
    }
    return [
      {
        unitName: String(product.unit || product.baseUnit || "STRIP").trim().toUpperCase(),
        conversionFactor: 1,
        price: Number(product.salePrice ?? product.price ?? 0)
      }
    ];
  }

  // Available units for the return product
  let returnAvailableUnits = $derived.by(() => {
    if (!selectedReturnProductId) return ["STRIP", "TABLET", "BOTOL", "BOX"];
    const p = branchProducts.find((bp) => bp.id === selectedReturnProductId || bp.productId === selectedReturnProductId);
    if (p) {
      const units = getProductUnits(p);
      if (units.length > 0) return units.map((u) => u.unitName);
    }
    return [p?.unit || "STRIP", "TABLET", "BOX"];
  });

  // Available batches for the return product
  let returnAvailableBatches = $derived.by(() => {
    if (!selectedReturnProductId) return [];
    const p = branchProducts.find((bp) => bp.id === selectedReturnProductId || bp.productId === selectedReturnProductId);
    if (p?.batches && Array.isArray(p.batches) && p.batches.length > 0) {
      return p.batches.map((b: any) => b.batchNo);
    }
    return [];
  });

  // Selected Sale Object
  let selectedSale = $derived(
    salesInvoices.find((s) => s.invoiceNo === selectedInvoiceNo || s.invoiceNumber === selectedInvoiceNo)
  );

  // Available items in the selected sale (hanya item yang valid, bukan yang dinolkan/void)
  let saleItems = $derived.by(() => {
    if (!selectedSale || !Array.isArray(selectedSale.items)) return [];
    return selectedSale.items.filter(
      (it: any) => !it.isVoided && Number(it.qty ?? it.quantity ?? 0) > 0 && Number(it.subtotal ?? 0) > 0
    );
  });

  let currentSaleItem = $derived(
    saleItems.find((s: any) => (s.productName || s.name) === selectedReturnProductName)
  );

  let maxReturnQty = $derived(
    invoiceMode === "INVOICE" && currentSaleItem
      ? Math.max(1, Number(currentSaleItem.qty ?? currentSaleItem.quantity ?? 1))
      : 9999
  );

  // Filtered products for replacement picker (Sama persis dengan POS: nama, SKU, barcode, deskripsi)
  let filteredReplacementProducts = $derived.by(() => {
    const q = replSearchQuery.toLowerCase().trim();
    if (!q) return [];
    return branchProducts
      .filter((p) => {
        const nameMatch = (p.name || p.productName || "").toLowerCase().includes(q);
        const skuMatch = (p.sku || "").toLowerCase().includes(q);
        const barcodeMatch = (p.barcode || "").toLowerCase().includes(q);
        const descMatch = (p.description || p.activeSubstance || "").toLowerCase().includes(q);
        return nameMatch || skuMatch || barcodeMatch || descMatch;
      })
      .slice(0, 10);
  });

  // Calculations:
  // X = Total Nilai Retur
  let totalReturnCredit = $derived(Math.max(0, returnQty * returnUnitPrice));

  // Y = Total Nilai Barang Pengganti
  let totalReplacementValue = $derived(
    replacementItems.reduce((acc, it) => acc + Number(it.subtotal || 0), 0)
  );

  // Selisih = Y - X
  let valueDifference = $derived(totalReplacementValue - totalReturnCredit);

  // Validity Checks
  let isValueValid = $derived.by(() => {
    if (compensationType === "REFUND_TUNAI") return totalReturnCredit > 0;
    // TUKAR_BARANG: Wajib ada item pengganti dan Y >= X
    return replacementItems.length > 0 && totalReplacementValue >= totalReturnCredit && totalReturnCredit > 0;
  });

  let cashChange = $derived(
    paymentMethod === "CASH" ? Math.max(0, cashReceived - valueDifference) : 0
  );

  let canSubmit = $derived.by(() => {
    if (!selectedReturnProductName || returnQty <= 0 || returnUnitPrice <= 0) return false;
    if (invoiceMode === "INVOICE" && returnQty > maxReturnQty) return false;
    if (compensationType === "TUKAR_BARANG") {
      if (replacementItems.length === 0) return false;
      if (totalReplacementValue < totalReturnCredit) return false;
      if (valueDifference > 0 && paymentMethod === "CASH" && cashReceived < valueDifference) return false;
    }
    return true;
  });

  // Load supporting data whenever modal opens
  async function loadData() {
    isLoadingData = true;
    try {
      const [prodRes, masterRes, salesRes] = await Promise.all([
        api.transfer.getBranchProducts(effectiveBranchId).catch(() => ({ success: false, data: [] })),
        api.erp.getProducts().catch(() => ({ success: false, data: [] })),
        api.erp.getSales(100, effectiveBranchId).catch(() => ({ success: false, data: [] }))
      ]);

      const branchItems = (prodRes?.success && Array.isArray(prodRes.data)) ? prodRes.data : [];
      const masterItems = (masterRes?.success && Array.isArray(masterRes.data)) ? masterRes.data : [];

      if (branchItems.length > 0) {
        const masterMap = new Map<string, any>(masterItems.map((m: any) => [m.id, m]));
        branchProducts = branchItems.map((bp: any) => {
          const m: any = masterMap.get(bp.id || bp.productId);
          return {
            ...bp,
            drugClass: bp.drugClass || m?.drugClass || "OTC",
            sku: bp.sku || m?.sku || "",
            units: (bp.units && bp.units.length > 0) ? bp.units : (m?.units || [])
          };
        });
      } else if (masterItems.length > 0) {
        branchProducts = masterItems.map((m: any) => ({
          id: m.id,
          name: m.name,
          sku: m.sku || "",
          barcode: m.barcode || "",
          drugClass: m.drugClass || "OTC",
          baseUnit: m.baseUnit || "PCS",
          salePrice: Number(m.sellPriceGeneral || m.price || 0),
          stock: Number(m.stock || 100),
          units: m.units || []
        }));
      }

      if (salesRes?.success && Array.isArray(salesRes.data)) {
        salesInvoices = salesRes.data;
      }
    } catch (e) {
      console.warn("CustomerReturnExchangeModal loadData error:", e);
    } finally {
      isLoadingData = false;
    }
  }

  $effect(() => {
    if (isOpen) {
      loadData();
      resetForm();
    }
  });

  function resetForm() {
    selectedInvoiceNo = "";
    customerName = "Pelanggan Umum (Walk-in)";
    selectedReturnProductId = "";
    selectedReturnProductName = "";
    returnBatchNo = "";
    returnQty = 1;
    returnUnit = "STRIP";
    returnUnitPrice = 0;
    stockDisposition = "LAYAK_JUAL";
    compensationType = "TUKAR_BARANG";
    reasonCategory = "Salah Beli Obat";
    reasonNotes = "";
    replacementItems = [];
    replSearchQuery = "";
    showReplAutocomplete = false;
    selectedReplIndex = 0;
    paymentMethod = "CASH";
    cashReceived = 0;
    completedReturnResult = null;
    showReceiptPrintModal = false;
  }

  // Handle invoice change
  function handleSelectInvoice(invNo: string) {
    selectedInvoiceNo = (invNo || "").trim();
    const sale = salesInvoices.find(
      (s) => s.invoiceNo === selectedInvoiceNo || s.invoiceNumber === selectedInvoiceNo
    );
    if (sale) {
      customerName = sale.customerName || sale.patientName || "Pelanggan Umum";
      const validItems = (sale.items || []).filter(
        (it: any) => !it.isVoided && Number(it.qty ?? it.quantity ?? 0) > 0 && Number(it.subtotal ?? 0) > 0
      );
      if (validItems.length > 0) {
        handleSelectSaleItem(validItems[0]);
      } else {
        selectedReturnProductId = "";
        selectedReturnProductName = "";
        returnUnitPrice = 0;
        returnQty = 1;
      }
    } else {
      selectedInvoiceNo = "";
      selectedReturnProductId = "";
      selectedReturnProductName = "";
      returnUnitPrice = 0;
      returnQty = 1;
    }
  }

  function handleSelectSaleItem(item: any) {
    selectedReturnProductId = item.productId || item.id || "";
    selectedReturnProductName = item.productName || item.name || "";
    returnBatchNo = item.batchNo || "";
    returnUnit = item.unitName || item.unit || "STRIP";
    returnUnitPrice = Number(item.unitPrice || item.price || 0);
    returnQty = 1;
  }

  // Handle manual product select for return
  function handleManualReturnProductSelect(p: any) {
    selectedReturnProductId = p.id;
    selectedReturnProductName = p.name;
    const units = getProductUnits(p);
    returnUnit = units[0]?.unitName || p.unit || "STRIP";
    returnUnitPrice = Number(units[0]?.price || p.salePrice || p.price || 0);
    returnBatchNo = p.batches?.[0]?.batchNo || "";
  }

  function handleReturnUnitChange(newUnit: string) {
    returnUnit = newUnit;
    const p = branchProducts.find((bp) => bp.id === selectedReturnProductId || bp.productId === selectedReturnProductId);
    if (p) {
      const units = getProductUnits(p);
      const matched = units.find((u) => u.unitName.toUpperCase() === newUnit.toUpperCase());
      if (matched && matched.price > 0) {
        returnUnitPrice = matched.price;
      }
    }
  }

  // Keyboard navigation untuk autocomplete pencarian obat pengganti (Persis POS)
  function handleReplSearchKeydown(e: KeyboardEvent) {
    if (filteredReplacementProducts.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      selectedReplIndex = (selectedReplIndex + 1) % filteredReplacementProducts.length;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      selectedReplIndex =
        (selectedReplIndex - 1 + filteredReplacementProducts.length) % filteredReplacementProducts.length;
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filteredReplacementProducts[selectedReplIndex] || filteredReplacementProducts[0];
      if (chosen) {
        handleSelectReplacementProduct(chosen);
      }
    } else if (e.key === "Escape") {
      showReplAutocomplete = false;
      replSearchQuery = "";
    }
  }

  // Pemilihan obat pengganti langsung masuk ke keranjang (Sama persis seperti sistem POS)
  function handleSelectReplacementProduct(p: any) {
    if (!p) return;
    const prodId = p.id || p.productId;
    const prodName = p.name || p.productName || "Obat";
    const units = getProductUnits(p);
    const defaultUnitObj = units[0] || {
      unitName: p.unit || p.baseUnit || "STRIP",
      conversionFactor: 1,
      price: Number(p.salePrice || p.price || 0)
    };
    const defaultUnitPrice = Math.round(defaultUnitObj.price || Number(p.salePrice || p.price || 0));

    // Cek apakah item dengan satuan yang sama sudah ada di keranjang pengganti (seperti di POS)
    const existingIndex = replacementItems.findIndex(
      (it) => it.productId === prodId && it.unit.toUpperCase() === defaultUnitObj.unitName.toUpperCase()
    );

    if (existingIndex >= 0) {
      const existing = replacementItems[existingIndex];
      const newQty = existing.qty + 1;
      replacementItems[existingIndex] = {
        ...existing,
        qty: newQty,
        subtotal: newQty * existing.unitPrice
      };
      replacementItems = [...replacementItems];
    } else {
      const newItem: ReplacementItem = {
        id: "repl-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
        productId: prodId,
        productName: prodName,
        sku: p.sku || "",
        drugClass: p.drugClass || "OTC",
        batchNo: p.batches?.[0]?.batchNo || undefined,
        qty: 1,
        unit: defaultUnitObj.unitName,
        unitPrice: defaultUnitPrice,
        subtotal: defaultUnitPrice,
        availableUnits: units
      };
      replacementItems = [...replacementItems, newItem];
    }

    // Reset pencarian dan kembalikan fokus (persis seperti POS agar siap ketik obat berikutnya)
    replSearchQuery = "";
    showReplAutocomplete = false;
    selectedReplIndex = 0;
    replSearchInputEl?.focus();
  }

  // Update satuan obat pengganti di tabel (otomatis mengubah harga satuan dan subtotal)
  function handleUpdateReplacementUnit(index: number, newUnitName: string) {
    const item = replacementItems[index];
    if (!item) return;
    const unitObj = item.availableUnits?.find(
      (u) => u.unitName.toUpperCase() === newUnitName.toUpperCase()
    );
    let newUnitPrice = unitObj ? unitObj.price : item.unitPrice;
    if (newUnitPrice <= 0 && unitObj) {
      const baseUnitObj = item.availableUnits?.find((u) => u.conversionFactor === 1) || item.availableUnits?.[0];
      const basePrice = baseUnitObj?.price || item.unitPrice;
      newUnitPrice = Math.round(basePrice * (unitObj.conversionFactor || 1));
    }

    replacementItems[index] = {
      ...item,
      unit: newUnitName,
      unitPrice: newUnitPrice,
      subtotal: item.qty * newUnitPrice
    };
    replacementItems = [...replacementItems];
  }

  // Update qty obat pengganti di tabel (otomatis menghitung subtotal)
  function handleUpdateReplacementQty(index: number, newQty: number) {
    const item = replacementItems[index];
    if (!item) return;
    const validQty = Math.max(1, Number(newQty) || 1);
    replacementItems[index] = {
      ...item,
      qty: validQty,
      subtotal: validQty * item.unitPrice
    };
    replacementItems = [...replacementItems];
  }

  function handleRemoveReplacementItem(index: number) {
    replacementItems = replacementItems.filter((_, idx) => idx !== index);
  }

  async function handleSubmitReturn() {
    if (!canSubmit) return;

    isSubmitting = true;
    try {
      const fullReason = [
        reasonCategory,
        reasonNotes.trim()
      ].filter(Boolean).join(" - ");

      const payload = {
        branchId: effectiveBranchId,
        customerName: customerName.trim() || "Pelanggan Umum",
        originalTrx: invoiceMode === "INVOICE" ? selectedInvoiceNo : "RETUR-MANUAL",
        productId: selectedReturnProductId || undefined,
        productName: selectedReturnProductName,
        batchNo: returnBatchNo || undefined,
        qty: returnQty,
        unit: returnUnit,
        refundAmount: totalReturnCredit,
        stockDisposition,
        compensationType,
        reason: fullReason,
        cashier: authStore.user?.fullName || "Kasir",
        replacementItems: compensationType === "TUKAR_BARANG" ? replacementItems : undefined,
        additionalPaid: compensationType === "TUKAR_BARANG" ? Math.max(0, valueDifference) : undefined,
        paymentMethod: compensationType === "TUKAR_BARANG" && valueDifference > 0 ? paymentMethod : undefined
      };

      const res = await api.returns.createCustomerReturn(payload);
      if (res?.success && res.data) {
        completedReturnResult = {
          ...res.data,
          replacementItems,
          additionalPaid: Math.max(0, valueDifference),
          paymentMethod,
          returnCredit: totalReturnCredit,
          replacementTotal: totalReplacementValue,
          cashReceived,
          cashChange
        };

        alertStore.toast(
          `Retur penjualan ${res.data.returnNumber} berhasil diproses.`,
          "success",
          "Retur & Tukar Barang Berhasil"
        );

        onsuccess?.(res.data);
        showReceiptPrintModal = true;
      } else {
        throw new Error(res?.error || "Gagal menyimpan transaksi retur.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Memproses Retur", err.message || "Terjadi kesalahan saat memproses retur.");
    } finally {
      isSubmitting = false;
    }
  }

  function handleCloseModal() {
    onclose();
  }

  function triggerPrintNota() {
    window.print();
  }
</script>

{#if isOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !p-4 bg-[#0a192f]/60 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen {showReceiptPrintModal ? 'print-active-sheet' : ''}"
    onclick={(e) => {
      if (e.target === e.currentTarget && !showReceiptPrintModal) handleCloseModal();
    }}
    role="presentation"
  >
    {#if showReceiptPrintModal && completedReturnResult}
      <!-- NOTA BUKTI TUKAR BARANG / RETUR PRINT PREVIEW -->
      <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto animate-in zoom-in-95 print-sheet-card">
        <div class="flex items-center justify-between pb-3 border-b border-slate-100 no-print">
          <div class="flex items-center gap-2">
            <CheckCircle2 class="w-5 h-5 text-emerald-600" />
            <h3 class="text-sm font-bold text-slate-900">Transaksi Selesai</h3>
          </div>
          <button onclick={handleCloseModal} class="text-slate-400 hover:text-slate-600 p-1">
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Receipt Box (Simulasi Thermal 80mm) -->
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono space-y-2 text-slate-800">
          <div class="text-center font-bold text-sm">BUKTI RETUR & TUKAR BARANG</div>
          <div class="text-center text-[11px] text-slate-500 pb-2 border-b border-dashed border-slate-300">
            {completedReturnResult.returnNumber} &bull; {completedReturnResult.date || "Hari ini"}
          </div>

          <div class="space-y-1 text-[11px]">
            <div class="flex justify-between">
              <span class="text-slate-500">Pelanggan:</span>
              <span class="font-bold">{completedReturnResult.customerName}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">No. Struk Asal:</span>
              <span>{completedReturnResult.originalTrx}</span>
            </div>
            {#if completedReturnResult.newSaleInvoiceNo}
              <div class="flex justify-between text-brand-blue font-bold">
                <span class="text-slate-600">Struk Pengganti:</span>
                <span class="font-mono">{completedReturnResult.newSaleInvoiceNo}</span>
              </div>
            {/if}
            <div class="flex justify-between">
              <span class="text-slate-500">Kasir:</span>
              <span>{completedReturnResult.cashier}</span>
            </div>
          </div>

          <div class="py-2 border-t border-b border-dashed border-slate-300 space-y-2 text-[11px]">
            <div>
              <div class="font-bold text-brand-red-600">[BARANG DIRETUR]</div>
              <div class="flex justify-between">
                <span>{completedReturnResult.productName} ({completedReturnResult.qty} {completedReturnResult.unit})</span>
                <span class="font-bold text-brand-red-600">-{formatRupiah(completedReturnResult.refundAmount)}</span>
              </div>
            </div>

            {#if completedReturnResult.replacementItems?.length > 0}
              <div>
                <div class="font-bold text-brand-blue">[BARANG PENGGANTI]</div>
                {#each completedReturnResult.replacementItems as rep}
                  <div class="flex justify-between">
                    <span>{rep.productName} ({rep.qty} {rep.unit})</span>
                    <span>{formatRupiah(rep.subtotal)}</span>
                  </div>
                {/each}
              </div>
            {/if}
          </div>

          <div class="space-y-1 text-[11px] pt-1">
            <div class="flex justify-between">
              <span>Nilai Retur (Kredit):</span>
              <span class="font-bold">{formatRupiah(completedReturnResult.refundAmount)}</span>
            </div>
            <div class="flex justify-between">
              <span>Total Pengganti:</span>
              <span class="font-bold">{formatRupiah(completedReturnResult.replacementTotal)}</span>
            </div>
            {#if completedReturnResult.additionalPaid > 0}
              <div class="flex justify-between text-brand-blue font-bold text-xs pt-1 border-t border-slate-200">
                <span>Tambahan Bayar:</span>
                <span>{formatRupiah(completedReturnResult.additionalPaid)} ({completedReturnResult.paymentMethod})</span>
              </div>
              {#if completedReturnResult.paymentMethod === "CASH" && completedReturnResult.cashReceived > 0}
                <div class="flex justify-between text-slate-500 text-[10px]">
                  <span>Uang Diterima:</span>
                  <span>{formatRupiah(completedReturnResult.cashReceived)}</span>
                </div>
                <div class="flex justify-between text-emerald-700 font-bold text-[10px]">
                  <span>Kembalian:</span>
                  <span>{formatRupiah(completedReturnResult.cashChange)}</span>
                </div>
              {/if}
            {:else}
              <div class="text-center font-bold text-emerald-700 pt-1 text-[11px]">
                TUKAR SEIMBANG (TANPA TAMBAHAN BAYAR)
              </div>
            {/if}
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 no-print">
          <button
            type="button"
            onclick={handleCloseModal}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
          >
            Selesai & Tutup
          </button>
          <button
            type="button"
            onclick={triggerPrintNota}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Printer class="w-4 h-4" />
            <span>Cetak Nota Struk</span>
          </button>
        </div>
      </div>
    {:else}
      <!-- FORM INPUT RETUR & TUKAR BARANG -->
      <div class="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
        <!-- Header -->
        <div class="flex items-center justify-between pb-3 border-b border-slate-100">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-brand-red-50 text-brand-red-600 flex items-center justify-center font-bold">
              <RotateCcw class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Retur Penjualan & Tukar Barang Pelanggan</h3>
              <p class="text-[11px] text-slate-400">Pengembalian obat dan penukaran barang pengganti dengan validasi nilai transaksi.</p>
            </div>
          </div>
          <button onclick={handleCloseModal} class="text-slate-400 hover:text-slate-600 p-1">
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Section 1: Data Retur Penjualan (Barang yang Dikembalikan) -->
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Package class="w-4 h-4 text-brand-red-600" />
              <span>1. Barang yang Dikembalikan (Retur)</span>
            </span>
            <div class="flex items-center gap-1.5 bg-slate-200/70 p-0.5 rounded-lg text-[11px]">
              <button
                type="button"
                onclick={() => {
                  if (invoiceMode !== "INVOICE") {
                    invoiceMode = "INVOICE";
                    selectedInvoiceNo = "";
                    selectedReturnProductId = "";
                    selectedReturnProductName = "";
                    returnUnitPrice = 0;
                    returnQty = 1;
                  }
                }}
                class="px-2.5 py-1 rounded-md font-bold transition-all {invoiceMode === 'INVOICE' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
              >
                Pilih Struk Penjualan
              </button>
              <button
                type="button"
                onclick={() => {
                  if (invoiceMode !== "MANUAL") {
                    invoiceMode = "MANUAL";
                    selectedInvoiceNo = "";
                    selectedReturnProductId = "";
                    selectedReturnProductName = "";
                    returnUnitPrice = 0;
                    returnQty = 1;
                  }
                }}
                class="px-2.5 py-1 rounded-md font-bold transition-all {invoiceMode === 'MANUAL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
              >
                Tanpa Struk (Manual)
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 text-xs">
            {#if invoiceMode === "INVOICE"}
              <div>
                <label for="ret-inv-select" class="block font-bold text-slate-700 mb-1">
                  Nomor Struk Penjualan:
                </label>
                <Select
                  id="ret-inv-select"
                  value={selectedInvoiceNo}
                  onchange={(val: any) => handleSelectInvoice(typeof val === "string" ? val : val?.currentTarget?.value ?? "")}
                  options={[
                    { value: "", label: "-- Pilih Struk Penjualan --" },
                    ...salesInvoices.map((sale: any) => ({
                      value: sale.invoiceNo || sale.invoiceNumber,
                      label: `${sale.invoiceNo || sale.invoiceNumber} - ${sale.customerName || sale.patientName || "Umum"} (${formatRupiah(sale.total || sale.grandTotal || 0)})`
                    }))
                  ]}
                />
              </div>
            {/if}

            <div class={invoiceMode === "MANUAL" ? "col-span-2" : ""}>
              <label for="ret-cust-name" class="block font-bold text-slate-700 mb-1">Nama Pelanggan:</label>
              <input
                id="ret-cust-name"
                type="text"
                bind:value={customerName}
                placeholder="Nama Pelanggan / Pasien..."
                class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue"
              />
            </div>

            <!-- Pilih Obat yang Diretur -->
            <div class="col-span-2">
              <label for="ret-prod-select" class="block font-bold text-slate-700 mb-1">
                Obat yang Diretur <span class="text-red-500">*</span>:
              </label>
              {#if invoiceMode === "INVOICE"}
                {#if !selectedInvoiceNo}
                  <Select
                    id="ret-prod-select"
                    value=""
                    disabled={true}
                    options={[
                      { value: "", label: "-- Pilih Struk Penjualan Terlebih Dahulu --" }
                    ]}
                  />
                {:else if saleItems.length === 0}
                  <Select
                    id="ret-prod-select"
                    value=""
                    disabled={true}
                    options={[
                      { value: "", label: "-- Tidak Ada Obat yang Valid pada Struk Ini --" }
                    ]}
                  />
                {:else}
                  <Select
                    id="ret-prod-select"
                    value={selectedReturnProductName}
                    onchange={(val: any) => {
                      const strVal = typeof val === "string" ? val : val?.currentTarget?.value ?? "";
                      const it = saleItems.find((s: any) => (s.productName || s.name) === strVal);
                      if (it) handleSelectSaleItem(it);
                    }}
                    options={[
                      { value: "", label: "-- Pilih Obat yang Diretur dari Struk --" },
                      ...saleItems.map((s: any) => ({
                        value: s.productName || s.name,
                        label: `${s.productName || s.name} - Dibeli: ${s.qty || 1} ${s.unitName || s.unit || "STRIP"} @ ${formatRupiah(s.unitPrice || s.price || 0)}`
                      }))
                    ]}
                  />
                {/if}
              {:else}
                <Select
                  id="ret-prod-select"
                  value={selectedReturnProductId}
                  onchange={(val: any) => {
                    const strVal = typeof val === "string" ? val : val?.currentTarget?.value ?? "";
                    const p = branchProducts.find((bp) => bp.id === strVal);
                    if (p) handleManualReturnProductSelect(p);
                  }}
                  options={[
                    { value: "", label: "-- Pilih Obat dari Katalog Cabang --" },
                    ...branchProducts.map((p: any) => ({
                      value: p.id,
                      label: `${p.name} - Stok: ${p.stock || p.totalStock || 0} ${p.unit || "STRIP"}`
                    }))
                  ]}
                />
              {/if}
            </div>

            <!-- Batch & Satuan & Qty & Harga -->
            <div>
              <label for="ret-batch" class="block font-bold text-slate-700 mb-1">No. Batch:</label>
              {#if returnAvailableBatches.length > 0}
                <Select
                  id="ret-batch"
                  bind:value={returnBatchNo}
                  // class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-medium"
                  options={[
                    { value: "", label: "-- Pilih Batch --" },
                    ...returnAvailableBatches.map((b: any) => ({
                      value: b.batchNo || b,
                      label: b.batchNo || b,
                    }))
                  ]}
                />
              {:else}
                <input
                  id="ret-batch"
                  type="text"
                  bind:value={returnBatchNo}
                  placeholder="No. Batch..."
                  class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                />
              {/if}
            </div>

            <div>
              <label for="ret-unit" class="block font-bold text-slate-700 mb-1">Satuan Retur:</label>
              <Select
                id="ret-unit"
                value={returnUnit}
                onchange={(val: any) => handleReturnUnitChange(typeof val === "string" ? val : val?.currentTarget?.value ?? "")}
                options={[
                  ...returnAvailableUnits.map((u: any) => ({
                    value: u,
                    label: u
                  }))
                ]}
              />
            </div>

            <div>
              <label for="ret-qty" class="block font-bold text-slate-700 mb-1">
                <span>Kuantitas Retur:</span>
                {#if invoiceMode === "INVOICE" && currentSaleItem}
                  <span class="text-[10px] text-slate-500 font-normal ml-1">
                    (Maks: {currentSaleItem.qty} {currentSaleItem.unitName || currentSaleItem.unit || returnUnit})
                  </span>
                {/if}
              </label>
              <input
                id="ret-qty"
                type="number"
                min="1"
                max={maxReturnQty}
                bind:value={returnQty}
                class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
              />
            </div>

            <div>
              <label for="ret-price" class="block font-bold text-slate-700 mb-1">Harga Satuan (Rp):</label>
              <NumberInput
                id="ret-price"
                thousandSeparator="."
                bind:value={returnUnitPrice}
                class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
              />
            </div>

            <!-- Disposisi Stok & Alasan -->
            <div>
              <label for="ret-disp" class="block font-bold text-slate-700 mb-1">Disposisi Stok:</label>
              <Select
                id="ret-disp"
                bind:value={stockDisposition}
                options={[
                  { value: "LAYAK_JUAL", label: "LAYAK JUAL (Masuk Stok Rak Aktif)" },
                  { value: "KARANTINA", label: "KARANTINA (Rusak / Cacat / Masuk Gudang Karantina)" },
                ]}
              />
            </div>

            <div>
              <label for="ret-reason-cat" class="block font-bold text-slate-700 mb-1">Alasan Retur:</label>
              <Select
                id="ret-reason-cat"
                bind:value={reasonCategory}
                options={[
                  { value: "Salah Beli Obat", label: "Salah Beli Obat" },
                  { value: "Reaksi Alergi / Ganti Resep Dokter", label: "Reaksi Alergi / Ganti Resep Dokter" },
                  { value: "Cacat / Kemasan Rusak", label: "Cacat / Kemasan Rusak" },
                  { value: "Keluhan Pasien Lainnya", label: "Keluhan Pasien Lainnya" },
                ]}
              />
            </div>
          </div>

          <!-- Total Nilai Retur Card -->
          <div class="mt-2 p-2.5 rounded-xl bg-brand-red-50/70 border border-brand-red-200/80 flex items-center justify-between text-xs font-bold text-brand-red-900">
            <span>TOTAL NILAI RETUR (KREDIT PELANGGAN):</span>
            <span class="text-sm font-mono font-black text-brand-red-600">{formatRupiah(totalReturnCredit)}</span>
          </div>
        </div>

        <!-- Section 2: Metode Kompensasi -->
        <div class="space-y-2">
          <span class="block text-xs font-bold text-slate-700">2. Pilih Metode Kompensasi:</span>
          <div class="grid grid-cols-2 gap-3 text-xs">
            <button
              type="button"
              onclick={() => (compensationType = "TUKAR_BARANG")}
              class="p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 {compensationType === 'TUKAR_BARANG' ? 'border-brand-blue bg-blue-50/60 ring-2 ring-blue-500/20 shadow-xs' : 'border-slate-200 bg-white hover:bg-slate-50'}"
            >
              <div class="w-6 h-6 rounded-lg bg-blue-100 text-brand-blue flex items-center justify-center font-bold mt-0.5 shrink-0">
                <ShoppingCart class="w-3.5 h-3.5" />
              </div>
              <div>
                <div class="font-bold text-slate-900">Tukar Barang / Replacement</div>
                <div class="text-[11px] text-slate-500 mt-0.5">Pelanggan menukar dengan obat atau barang lain (nilai tidak boleh di bawah nilai retur).</div>
              </div>
            </button>

            <button
              type="button"
              onclick={() => (compensationType = "REFUND_TUNAI")}
              class="p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 {compensationType === 'REFUND_TUNAI' ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs' : 'border-slate-200 bg-white hover:bg-slate-50'}"
            >
              <div class="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold mt-0.5 shrink-0">
                <DollarSign class="w-3.5 h-3.5" />
              </div>
              <div>
                <div class="font-bold text-slate-900">Pengembalian Uang Tunai</div>
                <div class="text-[11px] text-slate-500 mt-0.5">Uang tunai senilai retur dikembalikan langsung dari kas kasir kepada pelanggan.</div>
              </div>
            </button>
          </div>
        </div>

        <!-- Section 3: Keranjang Barang Pengganti (Khusus TUKAR_BARANG) -->
        {#if compensationType === "TUKAR_BARANG"}
          <div class="p-4 rounded-xl bg-blue-50/40 border border-blue-200/70 space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-brand-blue flex items-center gap-1.5">
                <ShoppingCart class="w-4 h-4 text-brand-blue" />
                <span>3. Keranjang Barang Pengganti (Multi-Item)</span>
              </span>
              <span class="text-[11px] font-semibold text-slate-500">
                {replacementItems.length} item dipilih
              </span>
            </div>

            <!-- Input Pencarian Obat Pengganti Cepat (Persis Pemanggilan POS) -->
            <div class="relative">
              <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                bind:this={replSearchInputEl}
                type="text"
                bind:value={replSearchQuery}
                onfocus={() => (showReplAutocomplete = true)}
                onkeydown={handleReplSearchKeydown}
                placeholder="Cari obat pengganti (ketik nama obat, SKU, atau scan barcode)..."
                class="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue shadow-xs"
              />
              {#if replSearchQuery}
                <button
                  type="button"
                  onclick={() => { replSearchQuery = ""; showReplAutocomplete = false; }}
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  title="Bersihkan pencarian"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              {/if}

              <!-- AUTOCOMPLETE POPUP DROPDOWN (Persis POS) -->
              {#if showReplAutocomplete && replSearchQuery.trim() && filteredReplacementProducts.length > 0}
                <div class="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-2xl border border-slate-200 z-50 max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {#each filteredReplacementProducts as p, mIdx}
                    {@const units = getProductUnits(p)}
                    {@const primaryUnit = units[0]}
                    {@const price = primaryUnit ? primaryUnit.price : Number(p.salePrice || p.price || 0)}
                    {@const stock = Number(p.stock ?? p.totalStock ?? 0)}
                    <button
                      type="button"
                      onclick={() => handleSelectReplacementProduct(p)}
                      class="w-full px-3 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer {mIdx === selectedReplIndex ? 'bg-blue-50/90 text-blue-950 font-bold' : 'hover:bg-slate-50'}"
                    >
                      <div class="flex items-center gap-2">
                        <span class="w-5 h-5 rounded {p.drugClass === 'ETHICAL' || p.drugClass === 'KERAS' ? 'bg-rose-100 text-rose-800' : p.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-bold flex items-center justify-center shrink-0">
                          {p.drugClass === 'ETHICAL' || p.drugClass === 'KERAS' ? 'K' : p.drugClass === 'LIMITED_OTC' ? 'W' : 'G'}
                        </span>
                        <div>
                          <div class="font-bold text-slate-900">{p.name || p.productName}</div>
                          <div class="text-[10px] text-slate-500 font-normal">
                            <span class="text-brand-blue font-bold">{formatRupiah(price)}/{primaryUnit?.unitName || p.unit || "PCS"}</span>
                            {#if p.sku} &bull; <span class="font-mono text-slate-400">{p.sku}</span>{/if}
                            &bull; <span class="{stock > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'}">Stok: {stock} {p.baseUnit || primaryUnit?.unitName || "PCS"}</span>
                          </div>
                        </div>
                      </div>
                      <span class="text-[11px] font-mono font-bold text-brand-blue shrink-0">
                        + Tambah
                      </span>
                    </button>
                  {/each}
                </div>
              {:else if showReplAutocomplete && replSearchQuery.trim().length >= 2}
                <div class="absolute left-0 right-0 top-full mt-1 bg-white p-3 rounded-xl shadow-xl border border-slate-200 z-50 text-center text-xs text-slate-500">
                  Tidak ada obat pengganti yang cocok dengan "<strong>{replSearchQuery}</strong>".
                </div>
              {/if}
            </div>

            <!-- Tabel Daftar Barang Pengganti (Editable Real-Time In-Cell seperti POS) -->
            {#if replacementItems.length === 0}
              <div class="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-white space-y-1">
                <p class="font-semibold text-slate-600">Keranjang Pengganti Masih Kosong</p>
                <p class="text-[11px] text-slate-400">Ketik nama obat atau scan barcode di kolom pencarian di atas untuk memasukkan obat pengganti.</p>
              </div>
            {:else}
              <div class="rounded-xl border border-slate-200 bg-white overflow-hidden text-xs shadow-xs">
                <table class="w-full text-left">
                  <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] font-bold">
                    <tr>
                      <th class="py-2 px-3 text-center w-10">No</th>
                      <th class="py-2 px-3">Obat Pengganti</th>
                      <th class="py-2 px-3 w-32">Satuan</th>
                      <th class="py-2 px-3 w-20 text-center">Qty</th>
                      <th class="py-2 px-3 text-right w-28">Harga</th>
                      <th class="py-2 px-3 text-right w-32">Subtotal</th>
                      <th class="py-2 px-3 text-center w-12">Aksi</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
                    {#each replacementItems as item, idx}
                      <tr class="hover:bg-blue-50/20 transition-colors">
                        <td class="py-2.5 px-3 text-slate-400 font-mono text-[11px] text-center">{idx + 1}</td>
                        <td class="py-2.5 px-3">
                          <div class="flex items-center gap-2">
                            <span class="w-4 h-4 rounded {item.drugClass === 'ETHICAL' || item.drugClass === 'KERAS' ? 'bg-rose-100 text-rose-800' : item.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'} text-[9px] font-bold flex items-center justify-center shrink-0">
                              {item.drugClass === 'ETHICAL' || item.drugClass === 'KERAS' ? 'K' : item.drugClass === 'LIMITED_OTC' ? 'W' : 'G'}
                            </span>
                            <div>
                              <div class="font-bold text-slate-900 leading-tight">{item.productName}</div>
                              {#if item.sku}
                                <div class="text-[10px] text-slate-400 font-mono">{item.sku}</div>
                              {/if}
                            </div>
                          </div>
                        </td>
                        <td class="py-2.5 px-3">
                          {#if item.availableUnits && item.availableUnits.length > 1}
                            <Select
                              value={item.unit}
                              onchange={(val: any) => handleUpdateReplacementUnit(idx, typeof val === "string" ? val : val?.currentTarget?.value || val)}
                              options={item.availableUnits.map(u => ({ value: u.unitName, label: u.unitName }))}
                            />
                          {:else}
                            <span class="font-bold text-slate-700 px-2 py-1 bg-slate-100 rounded-lg inline-block text-xs">
                              {item.unit}
                            </span>
                          {/if}
                        </td>
                        <td class="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min="1"
                            value={item.qty}
                            oninput={(e) => handleUpdateReplacementQty(idx, Number(e.currentTarget.value))}
                            class="w-16 px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono font-bold text-center text-xs text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue"
                          />
                        </td>
                        <td class="py-2.5 px-3 text-right font-mono text-xs text-slate-800">
                          {formatRupiah(item.unitPrice)}
                        </td>
                        <td class="py-2.5 px-3 text-right font-mono font-bold text-brand-blue text-xs">
                          {formatRupiah(item.subtotal)}
                        </td>
                        <td class="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onclick={() => handleRemoveReplacementItem(idx)}
                            class="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Hapus obat pengganti"
                          >
                            <Trash2 class="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
          </div>
        {/if}

        <!-- Section 4: Kalkulasi & Status Validasi Selisih Nilai -->
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div class="grid grid-cols-3 gap-3 text-xs">
            <div class="p-3 rounded-xl bg-white border border-slate-200">
              <span class="text-slate-500 font-semibold block text-[11px]">Nilai Barang Retur (X):</span>
              <span class="text-base font-mono font-black text-brand-red-600">{formatRupiah(totalReturnCredit)}</span>
            </div>

            <div class="p-3 rounded-xl bg-white border border-slate-200">
              <span class="text-slate-500 font-semibold block text-[11px]">Total Barang Pengganti (Y):</span>
              <span class="text-base font-mono font-black text-brand-blue">
                {compensationType === "TUKAR_BARANG" ? formatRupiah(totalReplacementValue) : "Rp 0 (Refund Tunai)"}
              </span>
            </div>

            <div class="p-3 rounded-xl border {compensationType === 'REFUND_TUNAI' ? 'bg-emerald-50 border-emerald-200' : valueDifference < 0 ? 'bg-red-50 border-red-300' : valueDifference === 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-blue-50 border-blue-200'}">
              <span class="font-semibold block text-[11px] {compensationType === 'REFUND_TUNAI' ? 'text-emerald-800' : valueDifference < 0 ? 'text-red-800' : valueDifference === 0 ? 'text-emerald-800' : 'text-blue-800'}">
                {compensationType === "REFUND_TUNAI" ? "Kompensasi Tunai:" : valueDifference < 0 ? "Kekurangan Nilai:" : valueDifference === 0 ? "Selisih Tukar:" : "Tambahan Bayar (Pelanggan):"}
              </span>
              <span class="text-base font-mono font-black {compensationType === 'REFUND_TUNAI' ? 'text-emerald-700' : valueDifference < 0 ? 'text-red-700' : valueDifference === 0 ? 'text-emerald-700' : 'text-brand-blue'}">
                {compensationType === "REFUND_TUNAI" ? formatRupiah(totalReturnCredit) : valueDifference < 0 ? `- ${formatRupiah(Math.abs(valueDifference))}` : formatRupiah(valueDifference)}
              </span>
            </div>
          </div>

          <!-- Peringatan Validasi Nilai Keras (Y >= X) -->
          {#if compensationType === "TUKAR_BARANG"}
            {#if replacementItems.length === 0}
              <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0" />
                <span>Silakan pilih minimal 1 item obat pengganti dari daftar di atas.</span>
              </div>
            {:else if valueDifference < 0}
              <div class="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex items-start gap-2.5">
                <AlertTriangle class="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div class="font-bold">Nilai Barang Pengganti Kurang Rp {formatRupiah(Math.abs(valueDifference))}</div>
                  <div class="text-[11px] text-red-700 mt-0.5">
                    Sesuai aturan apotek, total nilai barang pengganti ({formatRupiah(totalReplacementValue)}) tidak boleh di bawah nilai barang yang diretur ({formatRupiah(totalReturnCredit)}).
                    Pelanggan dapat menambah kuantitas atau memilih barang/obat lain untuk memenuhi nilai ini.
                  </div>
                </div>
              </div>
            {:else if valueDifference === 0}
              <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
                <span><strong>Tukar Seimbang (Pas):</strong> Nilai pengganti sama persis dengan nilai retur. Transaksi dapat langsung diselesaikan tanpa biaya tambahan.</span>
              </div>
            {:else}
              <!-- Y > X: Form Pembayaran Selisih -->
              <div class="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-bold text-brand-blue flex items-center gap-1.5">
                    <DollarSign class="w-4 h-4" />
                    <span>Pembayaran Selisih Kekurangan:</span>
                  </span>
                  <span class="text-sm font-mono font-black text-brand-blue">{formatRupiah(valueDifference)}</span>
                </div>

                <div class="grid grid-cols-4 gap-2 text-xs">
                  {#each [
                    { id: "CASH", label: "Tunai", icon: DollarSign },
                    { id: "QRIS", label: "QRIS", icon: QrCode },
                    { id: "TRANSFER", label: "Transfer", icon: CreditCard },
                    { id: "DEBIT", label: "Debit Card", icon: CreditCard }
                  ] as m}
                    <button
                      type="button"
                      onclick={() => (paymentMethod = m.id as any)}
                      class="p-2 rounded-xl border text-center font-bold transition-all flex flex-col items-center gap-1 {paymentMethod === m.id ? 'bg-white border-brand-blue text-brand-blue shadow-xs ring-2 ring-blue-500/20' : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'}"
                    >
                      <m.icon class="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  {/each}
                </div>

                {#if paymentMethod === "CASH"}
                  <div class="grid grid-cols-2 gap-3 text-xs pt-1">
                    <div>
                      <label for="cash-received-input" class="block font-bold text-slate-700 mb-1">Uang Tunai Diterima:</label>
                      <input
                        id="cash-received-input"
                        type="number"
                        min="0"
                        bind:value={cashReceived}
                        placeholder="Rp 0"
                        class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold text-slate-900"
                      />
                      <div class="flex gap-1.5 mt-1.5">
                        <button
                          type="button"
                          onclick={() => (cashReceived = valueDifference)}
                          class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                        >
                          Uang Pas
                        </button>
                        <button
                          type="button"
                          onclick={() => (cashReceived = Math.ceil(valueDifference / 50000) * 50000)}
                          class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                        >
                          Bulatkan (50k)
                        </button>
                      </div>
                    </div>

                    <div>
                      <span class="block font-bold text-slate-700 mb-1">Kembalian:</span>
                      <div class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono font-black text-sm {cashReceived >= valueDifference ? 'text-emerald-700' : 'text-slate-400'}">
                        {cashReceived >= valueDifference ? formatRupiah(cashChange) : "Rp 0"}
                      </div>
                    </div>
                  </div>
                {/if}
              </div>
            {/if}
          {/if}
        </div>

        <!-- Actions -->
        <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onclick={handleCloseModal}
            disabled={isSubmitting}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition-colors"
          >
            Batal
          </button>

          <button
            type="button"
            onclick={handleSubmitReturn}
            disabled={isSubmitting || !canSubmit}
            class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue hover:from-brand-red-700 hover:to-brand-blue-700 text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {#if isSubmitting}
              <RefreshCw class="w-4 h-4 animate-spin" />
              <span>Memproses Transaksi...</span>
            {:else}
              <Check class="w-4 h-4" />
              <span>Simpan & Selesaikan {compensationType === "TUKAR_BARANG" ? "Tukar Barang" : "Retur Tunai"}</span>
            {/if}
          </button>
        </div>
      </div>
    {/if}
  </div>
{/if}
