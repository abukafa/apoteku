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
  let branches = $state<Array<{ id: string; code?: string; name: string }>>([]);
  let activeBranchId = $state<string>(authStore.user?.branchId || "");
  let activeBranchName = $state<string>(
    authStore.user?.branchName ||
    (tenantStore.current?.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")
  );
  const canSelectBranch = $derived(authStore.canSelectBranch);

  async function handleBranchChange(e: Event) {
    const selectEl = e.currentTarget as HTMLSelectElement;
    const nextBranchId = selectEl.value;
    if (!nextBranchId || nextBranchId === activeBranchId) return;

    const nextBranch = branches.find((b) => b.id === nextBranchId);
    if (!nextBranch) return;

    if (sessionTally.length > 0) {
      const confirmed = await alertStore.confirm({
        type: "warning",
        title: "Ganti Cabang Opname?",
        message: `Daftar hitung saat ini berisi ${sessionTally.length} item untuk cabang "${activeBranchName}". Mengganti cabang ke "${nextBranch.name}" akan mengosongkan daftar hitung sementara.`,
        confirmText: "Ya, Ganti Cabang",
        cancelText: "Batal"
      });
      if (!confirmed) {
        selectEl.value = activeBranchId;
        return;
      }
      sessionTally = [];
    }

    activeBranchId = nextBranch.id;
    activeBranchName = nextBranch.name;
    activeProduct = null;
    selectedUnit = null;
    selectedBatch = null;
    selectedBatchId = "";
    isNewBatchMode = false;
    searchSuggestions = [];
    showSuggestions = false;
  }

  // Search & Scanner States
  let searchQuery = $state("");
  let isSearching = $state(false);
  let searchInputEl = $state<HTMLInputElement | null>(null);
  let searchContainerEl = $state<HTMLDivElement | null>(null);
  let searchSuggestions = $state<ScannedProduct[]>([]);
  let showSuggestions = $state(false);
  let selectedSuggestionIndex = $state(0);
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let latestSearchSeq = 0;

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
        handleSearchProduct(scannedText, true);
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

  function findExactMatch(list: ScannedProduct[], q: string): ScannedProduct | undefined {
    const lower = q.toLowerCase();
    const cleanLower = lower.replace(/^0+/, "");
    return list.find((p) => {
      const bc = (p.barcode || "").trim().toLowerCase();
      const sku = (p.sku || "").trim().toLowerCase();
      return (
        (bc && (bc === lower || (cleanLower && bc === cleanLower))) ||
        (sku && (sku === lower || (cleanLower && sku === cleanLower)))
      );
    });
  }

  function clearSearchSuggestions() {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    latestSearchSeq++;
    searchSuggestions = [];
    showSuggestions = false;
    selectedSuggestionIndex = 0;
  }

  function handleSearchInput() {
    const q = searchQuery.trim();
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (q.length < 2) {
      latestSearchSeq++;
      searchSuggestions = [];
      showSuggestions = false;
      selectedSuggestionIndex = 0;
      isSearching = false;
      return;
    }

    showSuggestions = true;
    selectedSuggestionIndex = 0;
    searchDebounceTimer = setTimeout(async () => {
      const seq = ++latestSearchSeq;
      isSearching = true;
      try {
        const res = await api.inventory.searchQuickCount(q, activeBranchId);
        if (seq !== latestSearchSeq) return;
        if (res?.success && Array.isArray(res.data)) {
          searchSuggestions = res.data;
          selectedSuggestionIndex = 0;
          showSuggestions = true;
        } else {
          searchSuggestions = [];
        }
      } catch (_) {
        if (seq !== latestSearchSeq) return;
        searchSuggestions = [];
      } finally {
        if (seq === latestSearchSeq) {
          isSearching = false;
        }
      }
    }, 220);
  }

  function selectSuggestion(prod: ScannedProduct) {
    clearSearchSuggestions();
    searchQuery = "";
    selectProductForCount(prod);
  }

  function handleSearchKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      if (searchSuggestions.length > 0) {
        e.preventDefault();
        showSuggestions = true;
        selectedSuggestionIndex = Math.min(selectedSuggestionIndex + 1, searchSuggestions.length - 1);
      }
    } else if (e.key === "ArrowUp") {
      if (searchSuggestions.length > 0) {
        e.preventDefault();
        selectedSuggestionIndex = Math.max(selectedSuggestionIndex - 1, 0);
      }
    } else if (e.key === "Escape") {
      if (showSuggestions) {
        e.preventDefault();
        showSuggestions = false;
      }
    }
  }

  function handleWindowClick(e: MouseEvent) {
    if (!showSuggestions) return;
    const target = e.target as Node | null;
    if (searchContainerEl && target && !searchContainerEl.contains(target)) {
      showSuggestions = false;
    }
  }

  async function handleSearchProduct(queryText?: string, fromScanner = false) {
    const q = (queryText ?? searchQuery).trim();
    if (!q) return;

    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }

    // Jika user menekan Enter saat dropdown sudah terbuka dengan pilihan
    if (!fromScanner && showSuggestions && searchSuggestions.length > 0) {
      const exact = findExactMatch(searchSuggestions, q);
      const chosen = exact || searchSuggestions[selectedSuggestionIndex] || searchSuggestions[0];
      if (chosen) {
        selectSuggestion(chosen);
        return;
      }
    }

    const seq = ++latestSearchSeq;
    isSearching = true;
    try {
      const res = await api.inventory.searchQuickCount(q, activeBranchId);
      if (seq !== latestSearchSeq) return;
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        const exact = findExactMatch(res.data, q);
        if (exact || res.data.length === 1) {
          selectSuggestion(exact || res.data[0]);
        } else {
          // Banyak obat cocok dengan kata kunci -> tampilkan dropdown agar user bisa memilih
          searchSuggestions = res.data;
          selectedSuggestionIndex = 0;
          showSuggestions = true;
        }
      } else {
        searchSuggestions = [];
        showSuggestions = false;
        playBeep(false);
        const errDetail = res?.error ? ` (${res.error})` : "";
        alertStore.warning("Obat Tidak Ditemukan", `Tidak ada data obat dengan barcode/SKU/nama "${q}".${errDetail}`);
      }
    } catch (e: any) {
      alertStore.danger("Pencarian Gagal", e.message);
    } finally {
      if (seq === latestSearchSeq) {
        isSearching = false;
      }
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

  async function addCurrentItemToTally() {
    if (!activeProduct || !selectedUnit) return;

    const countNumber = Math.max(0, Number(inputCount) || 0);
    const conv = selectedUnit.conversionFactor || 1;
    const baseQty = countNumber * conv;

    const batchNo = isNewBatchMode
      ? newBatchNo.trim().toUpperCase() || "NON-BATCH"
      : selectedBatch?.batchNo || "NON-BATCH";

    const rawExp = isNewBatchMode
      ? newBatchExp.trim()
      : String(selectedBatch?.expiredDate || "").trim();
    const expiredDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : "";

    const batchId = isNewBatchMode ? null : selectedBatch?.id || null;
    const systemStock = selectedBatch?.currentStock ?? 0;
    const cost = selectedBatch?.buyPrice || activeProduct.referenceBuyPriceBase || 0;
    const nowTime = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

    // Lapis 1: Deteksi duplikat (productId + batchNo + expiredDate) dalam sesi hitung saat ini
    const existingIdx = sessionTally.findIndex(
      (it) =>
        it.productId === activeProduct!.id &&
        it.batchNo.toUpperCase() === batchNo.toUpperCase() &&
        (it.expiredDate || "") === expiredDate
    );

    if (existingIdx !== -1) {
      const prev = sessionTally[existingIdx];
      const accumulatedBaseQty = prev.baseQty + baseQty;

      const isReplace = await alertStore.show({
        type: "warning",
        isConfirm: true,
        title: "Obat & Batch Sudah Ada di Daftar Hitung",
        message: `"${activeProduct.name}" (${batchNo}${expiredDate ? ` • ED ${expiredDate}` : ""}) sudah tercatat sebelumnya sebanyak ${prev.baseQty} ${activeProduct.baseUnit}. Pilih cara pembaruan:`,
        cancelText: "Batal",
        actionButton: {
          label: `Tambahkan (${prev.baseQty} + ${baseQty} = ${accumulatedBaseQty})`,
          onClick: () => {
            const updated: TallyItem = {
              ...prev,
              selectedUnitName: activeProduct!.baseUnit,
              conversionFactor: 1,
              inputQty: accumulatedBaseQty,
              baseQty: accumulatedBaseQty,
              notes: `Akumulasi Fisik: ${prev.baseQty} + ${baseQty} = ${accumulatedBaseQty} ${activeProduct!.baseUnit}`,
              timestamp: nowTime
            };
            sessionTally = [updated, ...sessionTally.filter((_, idx) => idx !== existingIdx)];
            playBeep(true);
            cancelActiveProduct();
          }
        },
        confirmText: `Timpa Jadi ${baseQty} ${activeProduct.baseUnit}`
      });

      if (isReplace) {
        const updated: TallyItem = {
          ...prev,
          selectedUnitName: selectedUnit.unitName,
          conversionFactor: conv,
          inputQty: countNumber,
          baseQty,
          notes: countNotes.trim()
            ? `${countNotes.trim()} (${countNumber} ${selectedUnit.unitName})`
            : `Revisi Hitung Fisik: ${countNumber} ${selectedUnit.unitName} (${baseQty} ${activeProduct.baseUnit})`,
          timestamp: nowTime
        };
        sessionTally = [updated, ...sessionTally.filter((_, idx) => idx !== existingIdx)];
        playBeep(true);
        cancelActiveProduct();
      }

      return;
    }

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
      timestamp: nowTime
    };

    sessionTally = [item, ...sessionTally];
    playBeep(true);
    cancelActiveProduct();
  }

  function removeTallyItem(tempId: string) {
    sessionTally = sessionTally.filter((it) => it.tempId !== tempId);
  }

  async function submitSessionTally(replacePending: boolean = false) {
    const shouldReplacePending = replacePending === true;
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
        replacePending: shouldReplacePending,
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
      } else if (res?.code === "DUPLICATE_PENDING_OPNAME" && Array.isArray(res.conflicts) && res.conflicts.length > 0) {
        const conflictDetails = res.conflicts.map(
          (c: any) =>
            `${c.productName} (${c.batchNumber || "NON-BATCH"}${c.expiredDate ? ` • ED ${c.expiredDate}` : ""}) — sudah ada di ${c.docNumber} (Fisik: ${c.actualQty} ${c.unit || ""}, oleh ${c.performedByName})`
        );
        isSubmittingSession = false;
        const confirmed = await alertStore.confirm({
          type: "warning",
          title: "Antrean SO Pending Sudah Ada",
          message:
            "Sebagian obat & batch berikut masih menunggu review pada dokumen SO sebelumnya. Jika dilanjutkan, antrean lama akan digantikan dengan hitungan terbaru agar data tidak menumpuk.",
          details: conflictDetails,
          confirmText: "Ya, Timpa Antrean Lama",
          cancelText: "Batal"
        });
        if (confirmed) {
          await submitSessionTally(true);
        }
        return;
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
        branches = res.data;
        const urlBranchId =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("branch_id")
            : null;
        const userBranchId = authStore.user?.branchId;
        const preferredId = canSelectBranch && urlBranchId ? urlBranchId : userBranchId;
        const matched = res.data.find((b: any) => b.id === preferredId);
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
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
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

<svelte:window onclick={handleWindowClick} />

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
      <div class="min-w-0">
        <h1 class="text-sm font-black tracking-tight text-white flex items-center gap-1.5">
          <span>STOK OPNAME</span>
        </h1>
        {#if canSelectBranch && branches.length > 1}
          <div class="mt-0.5 flex items-center gap-1">
            <Store class="w-3 h-3 text-emerald-400 shrink-0" />
            <select
              value={activeBranchId}
              onchange={handleBranchChange}
              aria-label="Pilih cabang stok opname"
              class="bg-slate-900/90 border border-slate-600 hover:border-emerald-500/70 focus:border-emerald-400 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200 outline-none max-w-[210px] truncate cursor-pointer"
            >
              {#each branches as b (b.id)}
                <option value={b.id} class="bg-slate-900 text-slate-100">
                  {b.name}
                </option>
              {/each}
            </select>
          </div>
        {:else}
          <p class="text-[11px] text-slate-400 truncate max-w-[200px] flex items-center gap-1">
            <Store class="w-3 h-3 text-emerald-400 shrink-0" />
            <span class="truncate">{activeBranchName}</span>
          </p>
        {/if}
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
        <div bind:this={searchContainerEl} class="relative flex-1">
          <input
            bind:this={searchInputEl}
            type="text"
            bind:value={searchQuery}
            oninput={handleSearchInput}
            onfocus={() => {
              if (searchQuery.trim().length >= 2 && searchSuggestions.length > 0) {
                showSuggestions = true;
              }
            }}
            onkeydown={handleSearchKeydown}
            autocomplete="off"
            placeholder="Scan barcode atau ketik nama obat..."
            class="w-full bg-slate-900 border border-slate-600 focus:border-emerald-500 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-white placeholder-slate-500 outline-none transition-all shadow-inner"
          />
          {#if isSearching}
            <Loader2 class="w-4 h-4 text-emerald-400 animate-spin absolute left-3 top-1/2 -translate-y-1/2" />
          {:else}
            <Search class="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          {/if}
          {#if searchQuery}
            <button
              type="button"
              onclick={() => {
                searchQuery = "";
                clearSearchSuggestions();
                searchInputEl?.focus();
              }}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
              aria-label="Hapus pencarian"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}

          <!-- AUTOCOMPLETE DROPDOWN PILIHAN OBAT -->
          {#if showSuggestions && searchSuggestions.length > 0}
            <div class="absolute left-0 right-0 top-full mt-1.5 bg-slate-800 border border-slate-600/90 rounded-xl shadow-2xl z-50 max-h-72 overflow-y-auto divide-y divide-slate-700/70 scrollbar-minimalist">
              {#each searchSuggestions as prod, idx (prod.id)}
                {@const totalStock = prod.batches.reduce((sum, b) => sum + Number(b.currentStock || 0), 0)}
                {@const isEthical = prod.drugClass === "ETHICAL" || prod.drugClass === "KERAS" || prod.drugClass === "NARKOTIKA" || prod.drugClass === "PSIKOTROPIKA"}
                {@const isLimited = prod.drugClass === "LIMITED_OTC" || prod.drugClass === "BEBAS_TERBATAS"}
                <button
                  type="button"
                  onclick={() => selectSuggestion(prod)}
                  onmouseenter={() => (selectedSuggestionIndex = idx)}
                  class="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer {idx === selectedSuggestionIndex ? 'bg-emerald-950/80 border-l-2 border-l-emerald-400' : 'hover:bg-slate-700/60'}"
                >
                  <div class="flex items-center gap-2.5 min-w-0 flex-1">
                    <span class="w-5 h-5 rounded shrink-0 text-[10px] font-bold flex items-center justify-center {isEthical ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' : isLimited ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'}">
                      {isEthical ? "K" : isLimited ? "W" : "G"}
                    </span>
                    <div class="min-w-0 flex-1">
                      <div class="font-bold text-xs text-white truncate flex items-center gap-1.5">
                        <span class="truncate">{prod.name}</span>
                        {#if prod.hasPendingOpname}
                          <span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-black uppercase shrink-0">
                            SO Pending
                          </span>
                        {/if}
                      </div>
                      <div class="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                        {prod.sku}{#if prod.barcode} &bull; {prod.barcode}{/if}{#if prod.rackLocation && prod.rackLocation !== "-"} &bull; Rak {prod.rackLocation}{/if}
                      </div>
                    </div>
                  </div>
                  <div class="text-right shrink-0">
                    <span class="inline-block px-1.5 py-0.5 rounded text-[10px] font-mono font-bold {totalStock > 0 ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60' : 'bg-slate-900 text-slate-400 border border-slate-700'}">
                      {totalStock} {prod.baseUnit}
                    </span>
                  </div>
                </button>
              {/each}
            </div>
          {:else if showSuggestions && !isSearching && searchQuery.trim().length >= 2}
            <div class="absolute left-0 right-0 top-full mt-1.5 bg-slate-800 border border-slate-600/90 rounded-xl shadow-2xl z-50 p-3 text-center text-xs text-slate-400">
              Tidak ditemukan obat untuk "<strong class="text-slate-200">{searchQuery}</strong>".
            </div>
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
        onclick={() => submitSessionTally(false)}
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
