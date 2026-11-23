<script lang="ts">
  import { onMount, onDestroy, tick } from "svelte";
  import {
    ArrowLeft,
    ScanBarcode,
    Camera,
    CameraOff,
    Search,
    Plus,
    Minus,
    CheckCircle2,
    Trash2,
    Package,
    Layers,
    Send,
    RefreshCw,
    X,
    AlertCircle,
    Store,
    Sparkles,
    Calendar,
    ChevronDown,
    Zap,
    RotateCcw,
    Loader2
  } from "lucide-svelte";
  import { BrowserMultiFormatReader } from "@zxing/browser";
  import { api } from "$lib/services/api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";

  interface UnitOption {
    id: string;
    unitName: string;
    conversionFactor: number;
    isBaseUnit: boolean;
  }

  interface BatchOption {
    id: string;
    batchNo: string;
    expiredDate: string;
    currentStock: number;
    buyPrice: number;
  }

  interface ScannedProduct {
    id: string;
    sku: string;
    barcode: string;
    name: string;
    activeSubstance: string;
    dosageForm: string;
    rackLocation: string;
    drugClass: string;
    baseUnit: string;
    referenceBuyPriceBase: number;
    units: UnitOption[];
    batches: BatchOption[];
  }

  interface TallyItem {
    tempId: string;
    productId: string;
    productName: string;
    sku: string;
    barcode: string;
    baseUnit: string;
    selectedUnitName: string;
    conversionFactor: number;
    batchId: string | null;
    batchNo: string;
    expiredDate: string;
    inputQty: number;
    baseQty: number;
    systemStockSnapshot: number;
    costPerUnit: number;
    notes: string;
    timestamp: string;
  }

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
  let scannerControls: any = null;
  let hasCameraPermission = $state<boolean | null>(null);
  let cameraErrorMessage = $state<string | null>(null);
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

  // Session Tally Sheet (List of counted items in this session)
  let sessionTally = $state<TallyItem[]>([]);
  let isSubmittingSession = $state(false);
  let isSuccessModalOpen = $state(false);
  let lastSubmittedDocNumber = $state("");

  // Synthetic Beep Sound
  function playBeep(success = true) {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (success) {
        osc.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.12);
      } else {
        osc.frequency.setValueAtTime(220, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      }
    } catch (_) {}
  }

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

    cameraErrorMessage = null;
    isCameraActive = true;
    isCameraStarting = true;

    // Tunggu agar elemen <video bind:this={videoEl}> selesai dimount di DOM oleh Svelte
    await tick();

    if (!videoEl) {
      isCameraActive = false;
      isCameraStarting = false;
      cameraErrorMessage = "Komponen video kamera tidak dapat dimuat.";
      return;
    }

    try {
      if (!codeReader) {
        codeReader = new BrowserMultiFormatReader();
      }

      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: "environment" },
          width: { min: 640, ideal: 1280 },
          height: { min: 480, ideal: 720 }
        },
        audio: false
      };

      scannerControls = await codeReader.decodeFromConstraints(
        constraints,
        videoEl,
        (result, error, controls) => {
          if (result) {
            const scannedText = result.getText();
            if (scannedText && scannedText.trim()) {
              playBeep(true);
              stopCamera();
              handleSearchProduct(scannedText.trim());
            }
          }
        }
      );

      hasCameraPermission = true;
      isCameraStarting = false;
      checkTorchSupport();
    } catch (err: any) {
      console.warn("Gagal membuka kamera scanner:", err);
      hasCameraPermission = false;
      isCameraStarting = false;
      isCameraActive = false;
      const errMsg = err?.message || "Izin kamera ditolak atau perangkat kamera tidak ditemukan.";
      cameraErrorMessage = errMsg;
      alertStore.danger("Izin Kamera Ditolak", errMsg);
    }
  }

  function stopCamera() {
    if (scannerControls) {
      try {
        scannerControls.stop();
      } catch (_) {}
      scannerControls = null;
    }
    if (videoEl && videoEl.srcObject) {
      try {
        const stream = videoEl.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      } catch (_) {}
      videoEl.srcObject = null;
    }
    isCameraActive = false;
    isCameraStarting = false;
    isTorchOn = false;
  }

  function checkTorchSupport() {
    try {
      if (videoEl && videoEl.srcObject) {
        const stream = videoEl.srcObject as MediaStream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          const capabilities = (track as any).getCapabilities?.();
          isTorchSupported = Boolean(capabilities?.torch);
        }
      }
    } catch (_) {
      isTorchSupported = false;
    }
  }

  async function toggleTorch() {
    try {
      if (videoEl && videoEl.srcObject) {
        const stream = videoEl.srcObject as MediaStream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          isTorchOn = !isTorchOn;
          await (track as any).applyConstraints({
            advanced: [{ torch: isTorchOn }]
          });
        }
      }
    } catch (e) {
      console.warn("Gagal mengubah status torch:", e);
    }
  }

  async function handleSearchProduct(queryText?: string) {
    const q = (queryText || searchQuery).trim();
    if (!q) return;

    isSearching = true;
    try {
      const res = await api.inventory.searchQuickCount(q, activeBranchId);
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        const prod: ScannedProduct = res.data[0];
        selectProductForCount(prod);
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
    // Default unit ke unit terkecil atau unit pertama
    selectedUnit = prod.units.find((u) => u.isBaseUnit) || prod.units[0] || {
      id: "base",
      unitName: prod.baseUnit,
      conversionFactor: 1,
      isBaseUnit: true
    };
    // Default batch ke batch pertama jika ada
    selectedBatch = prod.batches[0] || null;
    selectedBatchId = prod.batches[0]?.id || "";
    isNewBatchMode = prod.batches.length === 0;
    newBatchNo = "";
    newBatchExp = "";
    inputCount = 1;
    countNotes = "";
    playBeep(true);

    // Langsung fokuskan input jumlah fisik tanpa delay, blok angka 1 agar user bisa langsung ketik angka baru
    await tick();
    if (countInputEl) {
      countInputEl.focus();
      countInputEl.select();
    }
  }

  function handleBatchSelectChange(e: Event) {
    const val = (e.target as HTMLSelectElement).value;
    selectedBatchId = val;
    if (activeProduct) {
      selectedBatch = activeProduct.batches.find((b) => b.id === val) || null;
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

  // Tambahkan item terhitung ke lembar kerja sesi saat ini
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

    // Langsung siap untuk scan obat berikutnya tanpa popup blocking untuk latensi nol
    cancelActiveProduct();
  }

  function removeTallyItem(tempId: string) {
    sessionTally = sessionTally.filter((it) => it.tempId !== tempId);
  }

  // Kirim Seluruh Lembar Hitung Sesi Ini ke Back-Office (Status: PENDING)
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
        status: "PENDING", // KRITIS: HANYA SEBAGAI DRAFT / ANGKAPEMBANDING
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
</script>

<svelte:head>
  <title>Stok Opname &bull; {tenantStore.current.name || "Apotek Hafidz Farma"}</title>
</svelte:head>

<div class="min-h-screen bg-slate-900 text-slate-100 flex flex-col max-w-lg mx-auto shadow-2xl relative select-none">
  <!-- TOP APP BAR -->
  <header class="bg-slate-800/90 backdrop-blur-md border-b border-slate-700/80 px-4 py-3 sticky top-0 z-40 flex items-center justify-between">
    <div class="flex items-center gap-3">
      <a
        href="/stok"
        class="w-8 h-8 rounded-full bg-slate-700 hover:bg-slate-600 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
        title="Kembali ke Modul Stok"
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
      <!-- Session items counter pill -->
      <span class="px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-xs font-bold text-emerald-300 flex items-center gap-1">
        <span>{sessionTally.length}</span>
        <span class="text-[10px] font-normal text-emerald-400/80">Item</span>
      </span>
    </div>
  </header>

  <!-- BODY CONTENT -->
  <main class="flex-1 p-4 space-y-4 pb-28 overflow-y-auto">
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

      <!-- LIVE CAMERA SCANNER VIEWFINDER (IF ACTIVE) -->
      {#if isCameraActive}
        <div class="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-emerald-500 shadow-2xl h-72 sm:h-80 flex items-center justify-center animate-in fade-in zoom-in-95 duration-200">
          <!-- VIDEO ELEMENT UNTUK STREAM KAMERA HP -->
          <video
            bind:this={videoEl}
            autoplay
            playsinline
            muted
            class="w-full h-full object-cover"
          ></video>

          {#if isCameraStarting}
            <!-- LOADING STATE SAAT KAMERA SEDANG DIAKTIFKAN -->
            <div class="absolute inset-0 bg-slate-900/90 flex flex-col items-center justify-center gap-3 text-slate-200 z-20">
              <Loader2 class="w-8 h-8 animate-spin text-emerald-400" />
              <p class="text-xs font-bold text-white tracking-wide">Menghubungkan Kamera HP...</p>
              <p class="text-[11px] text-slate-400 text-center px-6">
                Bila muncul permintaan izin kamera di browser, pilih <strong>"Allow"</strong> atau <strong>"Izinkan"</strong>.
              </p>
            </div>
          {:else}
            <!-- SCANNER OVERLAY: TARGET FRAME & LASER -->
            <div class="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-10">
              <!-- Target Viewfinder Area -->
              <div class="relative w-64 h-36 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_20px_rgba(16,185,129,0.35)] flex items-center justify-center overflow-hidden">
                <!-- 4 Corners Visual Brackets -->
                <div class="absolute top-0 left-0 w-5 h-5 border-t-4 border-l-4 border-emerald-300 rounded-tl-lg"></div>
                <div class="absolute top-0 right-0 w-5 h-5 border-t-4 border-r-4 border-emerald-300 rounded-tr-lg"></div>
                <div class="absolute bottom-0 left-0 w-5 h-5 border-b-4 border-l-4 border-emerald-300 rounded-bl-lg"></div>
                <div class="absolute bottom-0 right-0 w-5 h-5 border-b-4 border-r-4 border-emerald-300 rounded-br-lg"></div>

                <!-- Animated Laser Beam -->
                <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#34d399] animate-pulse"></div>

                <!-- Central Guideline Label -->
                <span class="text-[10px] text-emerald-200 font-bold bg-black/70 px-3 py-1 rounded-full tracking-wider uppercase backdrop-blur-sm shadow border border-emerald-500/40">
                  Arahkan Barcode ke Sini
                </span>
              </div>

              <!-- Bottom Helper Note -->
              <p class="text-[10px] text-slate-300 font-medium bg-black/60 px-3 py-1 rounded-full mt-3 backdrop-blur-sm border border-slate-700">
                Mendukung Barcode EAN-13, Code-128 & QR Code
              </p>
            </div>

            <!-- FLOATING TOP CONTROLS: TORCH & CLOSE -->
            <div class="absolute top-3 inset-x-3 flex items-center justify-between z-20 pointer-events-auto">
              {#if isTorchSupported}
                <button
                  type="button"
                  onclick={toggleTorch}
                  class="px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all shadow-md {isTorchOn ? 'bg-amber-400 text-slate-950 font-black shadow-amber-400/50' : 'bg-black/60 text-white hover:bg-black/80 backdrop-blur-sm'}"
                  title="Nyalakan Lampu Senter / Flash HP"
                >
                  <Zap class="w-3.5 h-3.5 fill-current" />
                  <span>{isTorchOn ? "Senter ON" : "Senter"}</span>
                </button>
              {:else}
                <div class="w-1"></div>
              {/if}

              <button
                type="button"
                onclick={stopCamera}
                class="bg-black/70 hover:bg-red-600 text-white px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 backdrop-blur-sm transition-colors shadow-lg border border-white/10"
                title="Tutup Kamera"
              >
                <X class="w-4 h-4" />
                <span>Tutup</span>
              </button>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <!-- ACTIVE PRODUCT COUNTING CARD -->
    {#if activeProduct}
      <div class="bg-slate-800 border-2 border-emerald-500 rounded-2xl p-4 shadow-xl space-y-3 animate-in fade-in zoom-in-95 duration-100">
        <!-- Header Info Obat -->
        <div class="flex items-start justify-between gap-2 border-b border-slate-700/70 pb-2.5">
          <div class="space-y-0.5 min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-black uppercase {activeProduct.drugClass === 'KERAS' ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'}">
                {activeProduct.drugClass}
              </span>
              <span class="text-[10px] font-mono text-slate-400 truncate">SKU: {activeProduct.sku}</span>
              {#if activeProduct.rackLocation}
                <span class="text-[10px] text-slate-400">&bull; Rak: <strong class="text-slate-200">{activeProduct.rackLocation}</strong></span>
              {/if}
            </div>
            <h2 class="text-sm font-black text-white leading-snug truncate">
              {activeProduct.name}
            </h2>
          </div>

          <button
            type="button"
            onclick={cancelActiveProduct}
            class="text-slate-400 hover:text-white p-1 rounded-lg shrink-0"
            title="Batal"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- 1. PILIH KEMASAN / SATUAN -->
        <div class="space-y-1">
          <span class="text-[11px] font-bold text-slate-300">Satuan:</span>
          <div class="flex flex-wrap gap-1.5">
            {#each activeProduct.units as u}
              <button
                type="button"
                onclick={() => (selectedUnit = u)}
                class="py-1.5 px-3 rounded-lg text-xs font-bold transition-all border {selectedUnit?.id === u.id ? 'bg-emerald-600 text-white border-emerald-400 shadow-sm' : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-700'}"
              >
                {u.unitName}
                {#if u.conversionFactor > 1}
                  <span class="text-[10px] font-normal opacity-80">(x{u.conversionFactor})</span>
                {/if}
              </button>
            {/each}
          </div>
        </div>

        <!-- 2. PILIH BATCH (SELECT DROPDOWN JIKA ADA DATA) -->
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="text-[11px] font-bold text-slate-300">No. Batch:</span>
            <button
              type="button"
              onclick={() => (isNewBatchMode = !isNewBatchMode)}
              class="text-[11px] font-bold text-emerald-400 hover:underline inline-flex items-center gap-0.5"
            >
              {isNewBatchMode ? "Pilih Batch Ada" : "+ Batch Baru"}
            </button>
          </div>

          {#if !isNewBatchMode && activeProduct.batches.length > 0}
            <select
              value={selectedBatchId}
              onchange={handleBatchSelectChange}
              class="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none cursor-pointer"
            >
              {#each activeProduct.batches as b}
                <option value={b.id}>
                  {b.batchNo} {b.expiredDate ? `(ED: ${b.expiredDate})` : ""}
                </option>
              {/each}
            </select>
          {:else}
            <!-- Form Input Batch Baru -->
            <div class="grid grid-cols-2 gap-2 bg-slate-900 p-2.5 rounded-xl border border-slate-700">
              <div>
                <label for="new-batch-no" class="text-[10px] text-slate-400 block mb-0.5">No. Batch</label>
                <input
                  id="new-batch-no"
                  type="text"
                  bind:value={newBatchNo}
                  placeholder="Contoh: B24098"
                  class="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white uppercase font-mono outline-none"
                />
              </div>
              <div>
                <label for="new-batch-exp" class="text-[10px] text-slate-400 block mb-0.5">Exp Date</label>
                <input
                  id="new-batch-exp"
                  type="date"
                  bind:value={newBatchExp}
                  class="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>
          {/if}
        </div>

        <!-- 3. INPUT JUMLAH FISIK DI RAK (HANYA INPUT TEKS, AUTOFOCUS, ZERO LATENCY) -->
        <div class="space-y-1 pt-1">
          <label for="input-count-qty" class="text-xs font-bold text-slate-300 block">
            Jumlah Fisik ({selectedUnit?.unitName || activeProduct.baseUnit}):
          </label>
          <div class="relative">
            <input
              id="input-count-qty"
              bind:this={countInputEl}
              type="number"
              inputmode="numeric"
              min="0"
              bind:value={inputCount}
              onkeydown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCurrentItemToTally();
                }
              }}
              class="w-full bg-slate-950 border-2 border-emerald-500 focus:border-emerald-400 rounded-xl px-4 py-3 text-3xl font-black text-center text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/40 shadow-inner"
              placeholder="0"
            />
            {#if (selectedUnit?.conversionFactor || 1) > 1}
              <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 pointer-events-none">
                = {(Number(inputCount) || 0) * (selectedUnit?.conversionFactor || 1)} {activeProduct.baseUnit}
              </span>
            {/if}
          </div>
        </div>

        <!-- TOMBOL SIMPAN KE LEMBAR KERJA -->
        <button
          type="button"
          onclick={addCurrentItemToTally}
          class="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/50 transition-all cursor-pointer mt-2"
        >
          <CheckCircle2 class="w-4 h-4" />
          <span>Simpan & Lanjut ({inputCount} {selectedUnit?.unitName || activeProduct.baseUnit})</span>
        </button>
      </div>
    {/if}

    <!-- LEMBAR KERJA SESI INI (TALLY LIST) -->
    <div class="space-y-3">
      <div class="flex items-center justify-between px-1">
        <h3 class="text-xs font-black text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
          <Layers class="w-4 h-4 text-emerald-400" />
          <span>Lembar Kerja Sesi Ini ({sessionTally.length} Obat)</span>
        </h3>
        {#if sessionTally.length > 0}
          <button
            type="button"
            onclick={() => {
              if (confirm("Kosongkan lembar kerja sesi ini?")) {
                sessionTally = [];
              }
            }}
            class="text-[11px] text-red-400 hover:text-red-300 font-bold"
          >
            Reset
          </button>
        {/if}
      </div>

      {#if sessionTally.length === 0}
        <div class="bg-slate-800/40 border border-slate-700/50 rounded-2xl p-6 text-center space-y-1">
          <Package class="w-8 h-8 text-slate-600 mx-auto" />
          <p class="text-xs font-semibold text-slate-400">Lembar sesi masih kosong</p>
          <p class="text-[10px] text-slate-500">Scan barcode atau cari nama obat untuk mulai</p>
        </div>
      {:else}
        <div class="space-y-2">
          {#each sessionTally as item}
            <div class="bg-slate-800 border border-slate-700/80 rounded-xl p-3 flex items-center justify-between gap-3 shadow-md">
              <div class="space-y-0.5 flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <h4 class="text-xs font-bold text-white truncate">{item.productName}</h4>
                </div>
                <div class="text-[10px] text-slate-400 font-mono flex items-center gap-2">
                  <span>Batch: <strong class="text-slate-300">{item.batchNo}</strong></span>
                  {#if item.expiredDate && item.expiredDate !== "-"}
                    <span>&bull;</span>
                    <span>ED: {item.expiredDate}</span>
                  {/if}
                </div>
                <div class="text-[11px] font-bold text-emerald-400">
                  Fisik: {item.inputQty} {item.selectedUnitName}
                  {#if item.conversionFactor > 1}
                    <span class="text-slate-400 font-normal">({item.baseQty} {item.baseUnit})</span>
                  {/if}
                </div>
              </div>

              <div class="flex items-center gap-2">
                <span class="text-[10px] text-slate-500 font-mono">{item.timestamp}</span>
                <button
                  type="button"
                  onclick={() => removeTallyItem(item.tempId)}
                  class="w-8 h-8 rounded-lg bg-slate-700 hover:bg-red-950/60 hover:text-red-400 text-slate-400 flex items-center justify-center transition-colors"
                  title="Hapus baris ini"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </div>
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
  {#if isSuccessModalOpen}
    <div class="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="bg-slate-800 border border-slate-700 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl animate-in zoom-in-95">
        <div class="w-14 h-14 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
          <CheckCircle2 class="w-8 h-8" />
        </div>

        <div class="space-y-1">
          <h3 class="text-base font-black text-white">Lembar SO Terkirim</h3>
          <p class="text-xs font-mono text-emerald-400">{lastSubmittedDocNumber}</p>
          <p class="text-xs text-slate-300 pt-1">
            Data tersimpan sebagai draft pending untuk verifikasi Supervisor.
          </p>
        </div>

        <div class="pt-2 space-y-2">
          <button
            type="button"
            onclick={() => (isSuccessModalOpen = false)}
            class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors"
          >
            Mulai Sesi Hitung Baru
          </button>
          <a
            href="/stok"
            class="w-full py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold text-xs block transition-colors"
          >
            Kembali ke Modul Stok
          </a>
        </div>
      </div>
    </div>
  {/if}
</div>
