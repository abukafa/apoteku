<script lang="ts">
  import { Banknote, Store, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { api } from "$lib/services/api";
  import {
    calculateInvoiceLineNet,
    calculatePriceGrowthFromCatalog,
    validateDirectPurchaseCashSource,
    type DirectPurchaseAccount
  } from "@apoteku/core";
  import type { DrawerBalanceInfo, InvoiceItemRow } from "../types";
  import { calcRowSubtotal, prepareInvoiceItemsFromSp, resolveInvoiceUnitMeta } from "../utils";
  import DirectPurchaseCashSourcePicker from "../components/DirectPurchaseCashSourcePicker.svelte";
  import InvoiceItemsTable from "../components/InvoiceItemsTable.svelte";
  import InvoiceCatalogUpdateBar from "../components/InvoiceCatalogUpdateBar.svelte";
  import InvoiceTotalsSummary from "../components/InvoiceTotalsSummary.svelte";

  let {
    open = $bindable(false),
    branches = [],
    suppliers = [],
    products = [],
    selectedBranchId = "1",
    canReceiveInvoice = false,
    onSuccess
  }: {
    open: boolean;
    branches: any[];
    suppliers: any[];
    products: any[];
    selectedBranchId: string;
    canReceiveInvoice?: boolean;
    onSuccess?: () => Promise<void>;
  } = $props();

  let receiptNumber = $state("");
  let purchaseDate = $state(new Date().toISOString().slice(0, 10));
  let branchId = $state("");
  let vendorMode = $state<"FREE" | "MASTER">("FREE");
  let freeVendorName = $state("");
  let selectedSupplierName = $state("");
  let notes = $state("");
  let paymentAccount = $state<DirectPurchaseAccount>("KAS_LACI");
  let taxIncluded = $state(false);
  let updateSalePriceByMargin = $state(false);
  let isSaving = $state(false);

  let drawerInfo = $state<DrawerBalanceInfo | null>(null);
  let isLoadingDrawer = $state(false);
  let drawerError = $state("");

  let items = $state<InvoiceItemRow[]>([]);

  function generateReceiptNo() {
    return `PL-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  function resetForm() {
    receiptNumber = generateReceiptNo();
    purchaseDate = new Date().toISOString().slice(0, 10);
    branchId =
      selectedBranchId && selectedBranchId !== "ALL"
        ? selectedBranchId
        : authStore.getInitialBranchId({ allowAll: false, fallback: branches[0]?.id || "1" });
    vendorMode = "FREE";
    freeVendorName = "";
    selectedSupplierName = suppliers[0]?.name || "";
    notes = "";
    paymentAccount = "KAS_LACI";
    taxIncluded = false;
    updateSalePriceByMargin = false;
    items = prepareInvoiceItemsFromSp([], products).items;
  }

  async function loadDrawerBalance(targetBranchId: string) {
    if (!targetBranchId || targetBranchId === "ALL") {
      drawerInfo = null;
      return;
    }
    isLoadingDrawer = true;
    drawerError = "";
    try {
      const res = await api.erp.getPurchaseDrawerBalance(targetBranchId);
      if (res?.success && res.data) {
        drawerInfo = res.data;
      } else {
        drawerInfo = null;
        drawerError = res?.error || "Gagal memeriksa saldo Kas Laci.";
      }
    } catch (err: any) {
      drawerInfo = null;
      drawerError = err?.message || "Gagal memuat status shift kasir.";
    } finally {
      isLoadingDrawer = false;
    }
  }

  let wasOpen = $state(false);
  $effect(() => {
    if (open && !wasOpen) {
      resetForm();
    }
    wasOpen = open;
  });

  $effect(() => {
    if (open && branchId) {
      loadDrawerBalance(branchId);
    }
  });

  let subtotalBruto = $derived(
    items
      .filter((it) => !it.isRejected && (it.qty || 0) > 0)
      .reduce((acc, it) => acc + (it.qty || 0) * (it.hna || 0), 0)
  );
  let totalNetto = $derived(
    items
      .filter((it) => !it.isRejected && (it.qty || 0) > 0)
      .reduce((acc, it) => acc + calcRowSubtotal(it), 0)
  );
  let totalDiscount = $derived(subtotalBruto - totalNetto);
  let taxAmount = $derived(taxIncluded ? Math.round(totalNetto * 0.11) : 0);
  let grandTotal = $derived(totalNetto + taxAmount);

  let cashValidation = $derived(
    validateDirectPurchaseCashSource({
      paymentAccount,
      grandTotal,
      isShiftOpen: Boolean(drawerInfo?.isShiftOpen),
      drawerExpectedCash: Number(drawerInfo?.expectedCash || 0)
    })
  );

  let isDrawerBlocked = $derived(
    paymentAccount === "KAS_LACI" && (isLoadingDrawer || Boolean(drawerError) || !cashValidation.allowed)
  );

  let primaryBankHint = $derived.by(() => {
    const cur = tenantStore.current;
    if (cur?.bankName && cur?.bankAccountNumber) {
      return `${cur.bankName} • ${cur.bankAccountNumber}`;
    }
    return "Rekening bank operasional apotek";
  });

  async function handleSubmit() {
    if (!canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki izin mencatat pembelian (purchase:invoice:receive).");
      return;
    }
    if (!receiptNumber.trim()) {
      alertStore.warning("Validasi Nota", "Nomor nota / struk pembelian wajib diisi.");
      return;
    }
    const vendorLabel =
      vendorMode === "MASTER" ? selectedSupplierName.trim() : freeVendorName.trim();
    if (!vendorLabel) {
      alertStore.warning(
        "Sumber Pembelian Kosong",
        vendorMode === "MASTER"
          ? "Pilih Distributor/PBF terlebih dahulu."
          : "Ketik nama toko / apotek tempat pembelian terlebih dahulu."
      );
      return;
    }

    const acceptedItems = items.filter((it) => !it.isRejected && (it.qty || 0) > 0);
    if (acceptedItems.length === 0) {
      alertStore.warning("Item Kosong", "Tambahkan minimal 1 item obat dengan Qty > 0.");
      return;
    }

    if (paymentAccount === "KAS_LACI" && !cashValidation.allowed) {
      alertStore.danger("Kas Laci Tidak Dapat Digunakan", cashValidation.reason || "Periksa status shift & saldo laci.");
      return;
    }

    const masterSupplier =
      vendorMode === "MASTER" ? suppliers.find((s) => s.name === selectedSupplierName) : undefined;

    isSaving = true;
    try {
      const payload = {
        branchId,
        isCredit: false,
        paymentAccount,
        paymentMethod: paymentAccount === "BANK_TRANSFER" ? "TRANSFER" : "CASH",
        supplierId: masterSupplier?.id,
        supplierName: masterSupplier ? masterSupplier.name : vendorLabel,
        directVendorName: vendorMode === "FREE" ? vendorLabel : undefined,
        invoiceNumber: receiptNumber.trim().toUpperCase(),
        invoiceDate: purchaseDate,
        dueDate: purchaseDate,
        notes: notes.trim() || undefined,
        subtotal: subtotalBruto,
        discountAmount: totalDiscount,
        taxAmount,
        grandTotal,
        updateSalePriceByMargin:
          updateSalePriceByMargin &&
          acceptedItems.some((it) => Boolean(it.updateCatalogHna)),
        items: acceptedItems.map((item) => {
          const meta = resolveInvoiceUnitMeta(products, item.productId || item.productName, item.unit);
          const factor = Math.max(1, Number(item.conversionFactor || meta.factor || 1));
          const growth = calculatePriceGrowthFromCatalog(
            meta.buyPrice,
            item.hna || 0,
            item.disc1 || 0,
            item.disc2 || 0
          );
          return {
            productId: item.productId,
            productName: item.productName,
            batchNo: (item.batchNo || "").trim().toUpperCase(),
            expiredDate: (item.expiredDate || "").trim(),
            unitName: item.unit,
            conversionFactor: factor,
            qty: Number(item.qty || 0),
            qtyBase: Number(item.qty || 0) * factor,
            buyPrice: item.hna,
            growPrice: growth.growPrice,
            priceGrowthAmount: growth.growPrice,
            updateCatalogHna: Boolean(item.updateCatalogHna),
            discountPercent: item.disc1,
            discountAmount: calculateInvoiceLineNet(item.qty || 0, item.hna || 0, item.disc1 || 0, item.disc2 || 0).discountAmount,
            subtotal: calcRowSubtotal(item),
            isRejected: false
          };
        })
      };

      const res = await api.erp.createPurchase(payload);
      if (res?.success) {
        alertStore.success(
          "Pembelian Langsung Tersimpan",
          res.message || `Nota ${payload.invoiceNumber} tercatat lunas, stok bertambah, dan kas telah diperbarui.`
        );
        open = false;
        if (onSuccess) await onSuccess();
      } else {
        alertStore.danger("Gagal Menyimpan Pembelian", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Menyimpan Pembelian", err?.message || "Gagal menghubungi server.");
    } finally {
      isSaving = false;
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 !m-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-7xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] flex flex-col">
      <!-- HEADER -->
      <div class="flex items-center justify-between border-b border-slate-100 pb-3 flex-shrink-0">
        <div class="flex items-center gap-2.5 text-slate-900 font-bold">
          <div class="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Banknote class="w-4 h-4" />
          </div>
          <div>
            <div class="text-sm font-bold">Input Pembelian Langsung (Tunai / Transfer)</div>
            <div class="text-[11px] font-normal text-slate-500">Tanpa SP &amp; tanpa jatuh tempo &bull; langsung lunas dan memotong kas sumber dana</div>
          </div>
        </div>
        <button onclick={() => (open = false)} class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer" aria-label="Tutup">
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- BODY -->
      <div class="flex-1 overflow-y-auto space-y-4 pr-1 text-xs scrollbar-minimalist">
        <!-- HEADER INFORMASI NOTA & SUMBER PEMBELIAN -->
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
          <div class="sm:col-span-5">
            <label
              for={vendorMode === "FREE" ? "dp-vendor-free" : "dp-supplier"}
              class="font-bold text-slate-700 block mb-1.5"
            >
              Toko / Sumber Pembelian *
            </label>
            <div
              class="flex items-stretch w-full bg-white border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 transition-all {vendorMode === 'FREE' ? 'focus-within:border-emerald-500 focus-within:ring-emerald-500/20' : 'focus-within:border-[#1d63d8] focus-within:ring-blue-500/20'}"
            >
              <div
                class="inline-flex items-center bg-slate-100/90 border-r border-slate-200 p-0.5 shrink-0"
                role="group"
                aria-label="Pilih mode sumber pembelian"
              >
                <button
                  type="button"
                  onclick={() => (vendorMode = "FREE")}
                  class="px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer {vendorMode === 'FREE' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}"
                >
                  Toko Bebas
                </button>
                <button
                  type="button"
                  onclick={() => (vendorMode = "MASTER")}
                  class="px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer {vendorMode === 'MASTER' ? 'bg-white text-brand-blue-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}"
                >
                  Master PBF
                </button>
              </div>

              <div class="flex-1 min-w-0 flex items-center">
                {#if vendorMode === "FREE"}
                  <input
                    id="dp-vendor-free"
                    type="text"
                    bind:value={freeVendorName}
                    placeholder="Nama toko / apotek / marketplace..."
                    class="w-full h-full bg-transparent border-0 px-3 py-2 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none"
                  />
                {:else}
                  <SearchableSelect
                    id="dp-supplier"
                    variant="white"
                    bind:value={selectedSupplierName}
                    searchPlaceholder="Cari distributor PBF..."
                    class="w-full [&>button]:!border-0 [&>button]:!rounded-none [&>button]:!bg-transparent [&>button]:!shadow-none [&>button]:!ring-0"
                    options={suppliers.map((s) => ({
                      value: s.name,
                      label: s.name,
                      sublabel: s.code
                    }))}
                  />
                {/if}
              </div>
            </div>
          </div>

          <div class="sm:col-span-2">
            <label for="dp-no" class="font-bold text-slate-700 block mb-1.5">No. Nota / Struk *</label>
            <input
              id="dp-no"
              type="text"
              bind:value={receiptNumber}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-xs uppercase"
            />
          </div>

          <div class="sm:col-span-2">
            <label for="dp-date" class="font-bold text-slate-700 block mb-1.5">Tanggal Beli</label>
            <input
              id="dp-date"
              type="date"
              bind:value={purchaseDate}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono text-xs"
            />
          </div>

          <div class="sm:col-span-3">
            {#if authStore.canSelectBranch}
              <label for="dp-branch" class="font-bold text-slate-700 block mb-1.5">Cabang Penerima</label>
              <Select
                id="dp-branch"
                value={branchId}
                onchange={(val) => (branchId = val)}
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
              />
            {:else}
              <span class="font-bold text-slate-700 block mb-1.5">Cabang Penerima</span>
              <div class="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
                <Store class="w-4 h-4 text-brand-blue" />
                <span>{authStore.user?.branchName || branches.find((b) => b.id === branchId)?.name || "Cabang Utama"}</span>
              </div>
            {/if}
          </div>

          <div class="sm:col-span-8">
            <label for="dp-notes" class="font-bold text-slate-700 block mb-1">Catatan Pembelian (Opsional)</label>
            <input
              id="dp-notes"
              type="text"
              bind:value={notes}
              placeholder="Contoh: Beli CITO untuk resep pasien, bukti struk terlampir..."
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div class="sm:col-span-4 flex items-end pb-2">
            <label class="inline-flex items-center gap-2 font-bold text-slate-700 select-none cursor-pointer">
              <input type="checkbox" bind:checked={taxIncluded} class="rounded text-emerald-600 focus:ring-emerald-500" />
              <span>Tambah PPN 11% (Faktur Pajak)</span>
            </label>
          </div>
        </div>

        <!-- SUMBER DANA PEMBAYARAN (DENGAN VALIDASI SALDO KAS LACI LIVE) -->
        <DirectPurchaseCashSourcePicker
          bind:paymentAccount
          {grandTotal}
          {drawerInfo}
          {isLoadingDrawer}
          {drawerError}
          {cashValidation}
          {primaryBankHint}
          onRefreshDrawer={() => loadDrawerBalance(branchId)}
        />

        <!-- TABEL ITEM OBAT (REUSE 100% + GROW HARGA & UPDATE HNA) -->
        <InvoiceItemsTable bind:items {products} poNumber="NONE" />

        <!-- BAR SINKRONISASI HNA & HJA KATALOG -->
        <InvoiceCatalogUpdateBar bind:items bind:updateSalePriceByMargin />

        <!-- RINGKASAN TOTAL -->
        <InvoiceTotalsSummary
          {subtotalBruto}
          {totalDiscount}
          bind:taxIncluded
          {taxAmount}
          {grandTotal}
          mode="direct"
        />
      </div>

      <!-- FOOTER -->
      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSubmit}
          disabled={isSaving || isDrawerBlocked}
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
        >
          {#if isSaving}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Menyimpan &amp; Potong Kas...</span>
          {:else}
            <span>Simpan Pembelian Langsung</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
