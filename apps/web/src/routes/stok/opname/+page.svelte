<script lang="ts">
  import { onMount, onDestroy, tick } from "svelte";
  import { goto } from "$app/navigation";
  import {
    ArrowLeft,
    Search,
    X,
    Loader2,
    Camera,
    CameraOff,
    Store,
    RefreshCw,
    Send
  } from "lucide-svelte";
  import type { BrowserMultiFormatReader, IScannerControls } from "@zxing/browser";
  import { api } from "$lib/services/api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";

  import type { UnitOption, BatchOption, ScannedProduct, TallyItem } from "./types";
  import {
    playBeep,
    startBarcodeScanner,
    stopBarcodeScanner,
    checkTorchAvailability,
    toggleTorchLight
  } from "./camera";

  import OpnameScannerViewfinder from "./components/OpnameScannerViewfinder.svelte";
  import OpnameCountingCard from "./components/OpnameCountingCard.svelte";
  import OpnameTallyList from "./components/OpnameTallyList.svelte";
  import OpnameSuccessModal from "./components/OpnameSuccessModal.svelte";

  // Branch
  let activeBranchId = $state<string>(authStore.user?.branchId || "");
  let activeBranchName = $state<string>(
    authStore.user?.branchName ||
    (tenantStore.current?.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")
  );

  // Search & Scanner States
  let searchQuery = $state("");
  let isSearching = $state(false);
  let searchInputEl = $state<HTMLInputElement | null>(null);

  // Camera Barcode Scanner
  let isCameraActive = $state(false);
  let isCameraStarting = $state(false);
  let videoEl = $state<HTMLVideoElement | null>(null);
  let codeReader: BrowserMultiFormatReader | null = null;
  let scannerControls: IScannerControls | null = null;
  let isTorchSupported = $state(false);
  let isTorchOn = $state(false);

  // Active Selected Product for Counting
  let activeProduct = $state<ScannedProduct | null>(null);
  let selectedUnit = $state<UnitOption | null>(null);
  let selectedBatch = $state<BatchOption | null>(null);
  let selectedBatchId = $state<string>("");
  let isNewBatchMode = $state(false);
  let newBatchNo = $state("");
  let newBatchExp = $state("");
  let inputCount = $state<number | string>(1);
  let countNotes = $state("");
  let countInputEl = $state<HTMLInputElement | null>(null);

  // Session Tally Sheet
  let sessionTally = $state<TallyItem[]>([]);
  let isSubmittingSession = $state(false);
  let isSuccessModalOpen = $state(false);
  let lastSubmittedDocNumber = $state("");

  // Camera Scanner Functions
  async function startCamera() {
    if (isCameraActive || isCameraStarting) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alertStore.warning(
        "Kamera Tidak Didukung",
        "Browser Anda tidak mengizinkan akses kamera langsung. Pastikan dibuka melalui HTTPS atau jaringan lokal terpercaya."
      );
      return;
    }

    isCameraActive = true;
    isCameraStarting = true;
    await tick();

    if (!videoEl) {
      isCameraActive = false;
      isCameraStarting = false;
      return;
    }

    try {
      const res = await startBarcodeScanner(videoEl, (scannedText) => {
        playBeep(true);
        stopCamera();
        handleSearchProduct(scannedText);
      }, codeReader || undefined);

      codeReader = res.reader;
      scannerControls = res.controls;
      isCameraStarting = false;
      isTorchSupported = checkTorchAvailability(videoEl);
    } catch (err: any) {
      console.warn("Gagal membuka kamera scanner:", err);
      isCameraStarting = false;
      isCameraActive = false;
      alertStore.danger("Izin Kamera Ditolak", err?.message || "Izin kamera ditolak.");
    }
  }

  function stopCamera() {
    stopBarcodeScanner(videoEl, scannerControls);
    scannerControls = null;
    isCameraActive = false;
    isCameraStarting = false;
    isTorchOn = false;
  }

  async function toggleTorch() {
    isTorchOn = await toggleTorchLight(videoEl, isTorchOn);
  }

  async function handleSearchProduct(queryText?: string) {
    const q = (queryText || searchQuery).trim();
    if (!q) return;

    isSearching = true;
    try {
      const res = await api.inventory.searchQuickCount(q, activeBranchId);
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        selectProductForCount(res.data[0]);
        searchQuery = "";
      } else {
        playBeep(false);
        const errDetail = res?.error ? ` (${res.error})` : "";
        alertStore.warning("Obat Tidak Ditemukan", `Tidak ada data obat dengan barcode/SKU "${q}".${errDetail}`);
      }
    } catch (e: any) {
      alertStore.danger("Pencarian Gagal", e.message);
    } finally {
      isSearching = false;
    }
  }

  async function selectProductForCount(prod: ScannedProduct) {
    activeProduct = prod;
    selectedUnit = prod.units.find((u) => u.isBaseUnit) || prod.units[0] || {
      id: "base",
      unitName: prod.baseUnit,
      conversionFactor: 1,
      isBaseUnit: true
    };
    selectedBatch = prod.batches[0] || null;
    selectedBatchId = prod.batches[0]?.id || "";
    isNewBatchMode = prod.batches.length === 0;
    newBatchNo = "";
    newBatchExp = "";
    inputCount = 1;
    countNotes = "";
    playBeep(true);

    await tick();
    if (countInputEl) {
      countInputEl.focus();
      countInputEl.select();
    }
  }

  function cancelActiveProduct() {
    activeProduct = null;
    selectedUnit = null;
    selectedBatch = null;
    selectedBatchId = "";
    isNewBatchMode = false;
    setTimeout(() => searchInputEl?.focus(), 50);
  }

  function addCurrentItemToTally() {
    if (!activeProduct || !selectedUnit) return;

    const countNumber = Math.max(0, Number(inputCount) || 0);
    const conv = selectedUnit.conversionFactor || 1;
    const baseQty = countNumber * conv;

    const batchNo = isNewBatchMode
      ? newBatchNo.trim().toUpperCase() || "BATCH-BARU"
      : selectedBatch?.batchNo || "NO-BATCH";

    const expiredDate = isNewBatchMode
      ? newBatchExp || "2027-12-31"
      : selectedBatch?.expiredDate || "-";

    const batchId = isNewBatchMode ? null : selectedBatch?.id || null;
    const systemStock = selectedBatch?.currentStock ?? 0;
    const cost = selectedBatch?.buyPrice || activeProduct.referenceBuyPriceBase || 0;

    const item: TallyItem = {
      tempId: `tally-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      productId: activeProduct.id,
      productName: activeProduct.name,
      sku: activeProduct.sku,
      barcode: activeProduct.barcode,
      baseUnit: activeProduct.baseUnit,
      selectedUnitName: selectedUnit.unitName,
      conversionFactor: conv,
      batchId,
      batchNo,
      expiredDate,
      inputQty: countNumber,
      baseQty,
      systemStockSnapshot: systemStock,
      costPerUnit: cost,
      notes: countNotes.trim()
        ? `${countNotes.trim()} (${countNumber} ${selectedUnit.unitName})`
        : `Hitung Fisik: ${countNumber} ${selectedUnit.unitName} (${baseQty} ${activeProduct.baseUnit})`,
      timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    };

    sessionTally = [item, ...sessionTally];
    playBeep(true);
    cancelActiveProduct();
  }

  function removeTallyItem(tempId: string) {
    sessionTally = sessionTally.filter((it) => it.tempId !== tempId);
  }

  async function submitSessionTally() {
    if (sessionTally.length === 0) {
      alertStore.warning("Lembar Masih Kosong", "Belum ada obat yang dihitung dalam sesi ini.");
      return;
    }

    isSubmittingSession = true;
    try {
      const nowStr = new Date().toISOString();
      const operatorName = authStore.user?.fullName || "Petugas Kasir Lapangan";

      const payload = {
        branchId: activeBranchId || undefined,
        adjustmentDate: nowStr.slice(0, 10),
        status: "PENDING",
        reason: `OPNAME: Pencacahan Mandiri oleh ${operatorName}`,
        items: sessionTally.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          batchId: it.batchId,
          batchNo: it.batchNo,
          expiredDate: it.expiredDate,
          systemQty: it.systemStockSnapshot,
          actualQty: it.baseQty,
          costPerUnit: it.costPerUnit,
          notes: it.notes
        }))
      };

      const res = await api.inventory.submitQuickCountTally(payload);
      if (res?.success) {
        lastSubmittedDocNumber = res.data?.adjustment?.adjustmentNumber || res.data?.adjustmentNumber || "OPN-DRAFT";
        isSuccessModalOpen = true;
        sessionTally = [];
      } else {
        alertStore.danger("Gagal Menyimpan", res?.error || "Gagal mengirim hasil Opname.");
      }
    } catch (e: any) {
      alertStore.danger("Terjadi Kesalahan", e.message);
    } finally {
      isSubmittingSession = false;
    }
  }

  onMount(async () => {
    searchInputEl?.focus();
    try {
      const res = await api.branches.list();
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        const userBranchId = authStore.user?.branchId;
        const matched = res.data.find((b: any) => b.id === userBranchId);
        if (matched) {
          activeBranchId = matched.id;
          activeBranchName = matched.name;
        } else if (!activeBranchId || !res.data.some((b: any) => b.id === activeBranchId)) {
          activeBranchId = res.data[0].id;
          activeBranchName = res.data[0].name;
        }
      }
    } catch (_) {}
  });

  onDestroy(() => {
    stopCamera();
  });

  function handleBack() {
    if (typeof window !== "undefined") {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        goto("/stok");
      }
    }
  }
</script>

<svelte:head>
  <title>Stok Opname &bull; {tenantStore.current.name || "Apotek Hafidz Farma"}</title>
</svelte:head>

<div class="min-h-screen bg-slate-900 text-slate-100 flex flex-col max-w-lg mx-auto shadow-2xl relative select-none">
  <!-- TOP APP BAR -->
  <header class="bg-slate-800/90 backdrop-blur-md border-b border-slate-700/80 px-4 py-3 sticky top-0 z-40 flex items-center justify-between">
    <div class="flex items-center gap-3">
      <a
        href="/"
        onclick={(e) => {
          e.preventDefault();
          handleBack();
        }}
        class="w-8 h-8 rounded-full bg-slate-700 hover:bg-slate-600 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
        title="Kembali ke halaman sebelumnya"
      >
        <ArrowLeft class="w-4 h-4" />
      </a>
      <div>
        <h1 class="text-sm font-black tracking-tight text-white flex items-center gap-1.5">
          <span>STOK OPNAME</span>
        </h1>
        <p class="text-[11px] text-slate-400 truncate max-w-[200px] flex items-center gap-1">
          <Store class="w-3 h-3 text-emerald-400" />
          <span>{activeBranchName}</span>
        </p>
      </div>
    </div>

    <div class="flex items-center gap-2">
      <span class="px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-xs font-bold text-emerald-300 flex items-center gap-1">
        <span>{sessionTally.length}</span>
        <span class="text-[10px] font-normal text-emerald-400/80">Item</span>
      </span>
    </div>
  </header>

  <!-- BODY CONTENT -->
  <main class="flex-1 p-4 space-y-4 pb-28 overflow-y-auto no-scrollbar">
    <!-- SEARCH & CAMERA TRIGGER STRIP -->
    <div class="bg-slate-800 border border-slate-700/80 rounded-2xl p-3 shadow-lg space-y-3">
      <form
        onsubmit={(e) => {
          e.preventDefault();
          handleSearchProduct();
        }}
        class="relative flex items-center gap-2"
      >
        <div class="relative flex-1">
          <input
            bind:this={searchInputEl}
            type="text"
            bind:value={searchQuery}
            placeholder="Scan barcode atau ketik nama obat..."
            class="w-full bg-slate-900 border border-slate-600 focus:border-emerald-500 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-white placeholder-slate-500 outline-none transition-all shadow-inner"
          />
          <Search class="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          {#if searchQuery}
            <button
              type="button"
              onclick={() => (searchQuery = "")}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>

        <button
          type="button"
          disabled={isCameraStarting}
          onclick={() => {
            if (isCameraActive) {
              stopCamera();
            } else {
              startCamera();
            }
          }}
          class="px-3 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all {isCameraActive ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/30'}"
          title="Nyalakan Scanner Kamera HP"
        >
          {#if isCameraStarting}
            <Loader2 class="w-4 h-4 animate-spin" />
            <span class="hidden sm:inline">Membuka...</span>
          {:else if isCameraActive}
            <CameraOff class="w-4 h-4" />
            <span class="hidden sm:inline">Tutup</span>
          {:else}
            <Camera class="w-4 h-4" />
            <span>Scan HP</span>
          {/if}
        </button>
      </form>

      <!-- LIVE CAMERA SCANNER VIEWFINDER -->
      {#if isCameraActive}
        <OpnameScannerViewfinder
          bind:videoEl
          {isCameraStarting}
          {isTorchSupported}
          {isTorchOn}
          onToggleTorch={toggleTorch}
          onStopCamera={stopCamera}
        />
      {/if}
    </div>

    <!-- ACTIVE PRODUCT COUNTING CARD -->
    {#if activeProduct}
      <OpnameCountingCard
        {activeProduct}
        bind:selectedUnit
        bind:selectedBatch
        bind:selectedBatchId
        bind:isNewBatchMode
        bind:newBatchNo
        bind:newBatchExp
        bind:inputCount
        bind:countNotes
        bind:countInputEl
        onCancel={cancelActiveProduct}
        onAddTally={addCurrentItemToTally}
      />
    {/if}

    <!-- LEMBAR KERJA SESI INI (TALLY LIST) -->
    <OpnameTallyList
      {sessionTally}
      onRemoveItem={removeTallyItem}
      onResetTally={() => {
        if (confirm("Kosongkan lembar kerja sesi ini?")) {
          sessionTally = [];
        }
      }}
    />
  </main>

  <!-- BOTTOM STICKY ACTION BAR -->
  {#if sessionTally.length > 0}
    <footer class="fixed bottom-0 inset-x-0 max-w-lg mx-auto bg-slate-900/95 backdrop-blur-md border-t border-slate-800 p-3 z-40">
      <button
        type="button"
        disabled={isSubmittingSession}
        onclick={submitSessionTally}
        class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-emerald-950 transition-all cursor-pointer disabled:opacity-50"
      >
        {#if isSubmittingSession}
          <RefreshCw class="w-4 h-4 animate-spin" />
          <span>Mengirim...</span>
        {:else}
          <Send class="w-4 h-4" />
          <span>Kirim {sessionTally.length} Item ke Back-Office</span>
        {/if}
      </button>
    </footer>
  {/if}

  <!-- SUCCESS SUBMISSION MODAL -->
  <OpnameSuccessModal
    bind:open={isSuccessModalOpen}
    docNumber={lastSubmittedDocNumber}
    onStartNewSession={() => (isSuccessModalOpen = false)}
  />
</div>
