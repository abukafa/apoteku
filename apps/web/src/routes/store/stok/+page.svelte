<script lang="ts">
  import { onMount } from "svelte";
  import {
    Layers,
    ArrowUpDown,
    Package,
    AlertTriangle,
    ClipboardCheck,
    Boxes,
    Lock,
    WifiOff
  } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { loadReadSnapshot, saveReadSnapshot } from "$lib/stores/readSnapshotCache";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import {
    calculateTotalInventoryValuation,
    evaluateExpiryStatus,
    getOfflineRoutePolicy,
    isOfflineTabAllowed
  } from "@apoteku/core";

  import type { LedgerEntry, OpnameAdjustmentRecord } from "./types";
  import { getProductTotalStock, parseOpnameHistoryDocs, calcOpnameSummary } from "./utils";

  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import OfflineSnapshotBanner from "$lib/components/ui/OfflineSnapshotBanner.svelte";
  import StokHeader from "./components/StokHeader.svelte";
  import StokFeedbackBanner from "./components/StokFeedbackBanner.svelte";
  import StokMetricCards from "./components/StokMetricCards.svelte";
  import StokModals from "./components/StokModals.svelte";

  import TabKatalogObat from "./tabs/TabKatalogObat.svelte";
  import TabKartuStok from "./tabs/TabKartuStok.svelte";
  import TabPaketBundling from "./tabs/TabPaketBundling.svelte";
  import TabDefektaEd from "./tabs/TabDefektaEd.svelte";
  import TabOpnameRekonsiliasi from "./tabs/TabOpnameRekonsiliasi.svelte";
  import TabRekonsiliasiStokMinus from "./tabs/TabRekonsiliasiStokMinus.svelte";

  let products = $state<any[]>([]);
  let categories = $state<any[]>([
    { id: "ALL", name: "Semua Kategori" },
    { id: "cat-1", name: "Obat Bebas & Alkes" },
    { id: "cat-2", name: "Obat Bebas Terbatas" },
    { id: "cat-3", name: "Obat Keras" },
    { id: "cat-4", name: "Narkotika & Psikotropika" },
    { id: "cat-5", name: "Herbal & Suplemen" }
  ]);
  let branches = $state<any[]>([]);
  let bundles = $state<any[]>([]);
  let bundlesSyncedAt = $state<string | null>(null);
  let ledgerEntries = $state<LedgerEntry[]>([]);
  let opnameHistory = $state<OpnameAdjustmentRecord[]>([]);
  let pendingOpnameDocs = $state<any[]>([]);

  type StokTab = "katalog" | "kartu_stok" | "riwayat_opname" | "ed_defekta" | "paket" | "rekonsiliasi_minus";
  let activeTab = $state<StokTab>("katalog");

  bindUrlTab<StokTab>({
    allowedTabs: ["katalog", "kartu_stok", "riwayat_opname", "ed_defekta", "paket", "rekonsiliasi_minus"],
    defaultTab: "katalog",
    slugs: {
      kartu_stok: "kartu",
      riwayat_opname: "opname",
      ed_defekta: "defekta",
      rekonsiliasi_minus: "minus"
    },
    getTab: () => activeTab,
    setTab: (tab) => {
      activeTab = tab;
    }
  });
  let selectedBranchId = $state(authStore.getInitialBranchId({ allowAll: false, fallback: "1" }));
  let selectedProductIdForCard = $state<string>("");
  let expiryWarningDays = $state<number>(90);
  let deficitReconItems = $state<any[]>([]);
  let isLoadingDeficitRecon = $state(false);

  const canPerformOpname = $derived(authStore.can("inventory:opname"));
  const canAdjust = $derived(authStore.can("inventory:adjust"));
  const canStockSwap = $derived(authStore.canAny(["inventory:adjust", "inventory:opname"]));

  $effect(() => {
    if (!canPerformOpname && activeTab === "riwayat_opname") {
      activeTab = "katalog";
    }
  });

  async function loadDeficitReconciliation() {
    if (!networkStore.effectiveOnline) return;
    isLoadingDeficitRecon = true;
    try {
      const res = await api.inventory.getDeficitReconciliation(selectedBranchId);
      if (res?.success && Array.isArray(res.data)) {
        deficitReconItems = res.data;
      } else {
        deficitReconItems = [];
      }
    } catch (_) {
      deficitReconItems = [];
    } finally {
      isLoadingDeficitRecon = false;
    }
  }

  // Modal triggers
  let isProductModalOpen = $state(false);
  let editingProductId = $state<string | null>(null);
  let selectedProductForEdit = $state<any | null>(null);
  let isOpnameModalOpen = $state(false);
  let initialOpnameProductId = $state<string>("");
  let isStockSwapModalOpen = $state(false);
  let initialSwapTargetProductId = $state<string>("");
  let isQrModalOpen = $state(false);

  let notificationBanner = $state<{
    message: string;
    subtext?: string;
    targetTab?: "kartu_stok" | "riwayat_opname";
  } | null>(null);

  // Data Loading
  async function fetchProducts(force = true) {
    try {
      const liveBranches = await mockApi.getBranches();
      if (liveBranches && liveBranches.length > 0) {
        branches = liveBranches as any;
        const resolved = authStore.resolveBranchSelection(liveBranches as any[], {
          allowAll: false,
          currentBranchId: selectedBranchId
        });
        selectedBranchId = resolved.branchId;
      }
      await mockApi.ensureDataLoaded(selectedBranchId, force);
      const liveProds = await mockApi.searchProducts({ branchId: selectedBranchId, forceReload: force });
      if (liveProds && liveProds.length > 0) {
        products = liveProds as any;
        if (!selectedProductIdForCard && products[0]) {
          selectedProductIdForCard = products[0].id;
        }
      }
    } catch (_) {}
  }

  async function loadStockLedger(productId?: string) {
    if (!networkStore.effectiveOnline) return;
    try {
      const targetProdId = productId || (activeTab === "kartu_stok" ? selectedProductIdForCard : undefined);
      const res = await api.inventory.getLedger({
        branchId: selectedBranchId,
        productId: targetProdId || undefined,
        limit: targetProdId ? 1000 : 500
      });
      if (res?.success && Array.isArray(res.data)) {
        ledgerEntries = res.data;
      }
    } catch (e) {
      console.error("Gagal memuat kartu stok ledger:", e);
    }
  }

  $effect(() => {
    if (networkStore.effectiveOnline && activeTab === "kartu_stok" && selectedBranchId && selectedProductIdForCard) {
      loadStockLedger(selectedProductIdForCard);
    }
  });

  async function loadOpnameHistory() {
    if (!networkStore.effectiveOnline) return;
    if (!canPerformOpname && !canAdjust) {
      opnameHistory = [];
      pendingOpnameDocs = [];
      return;
    }
    try {
      const res = await api.inventory.getOpnameHistory({ branchId: selectedBranchId });
      if (res?.success && Array.isArray(res.data)) {
        if (res.data.length > 0) {
          const parsed = parseOpnameHistoryDocs(res.data);
          opnameHistory = parsed.committed;
          pendingOpnameDocs = parsed.pending;
        } else {
          opnameHistory = [];
          pendingOpnameDocs = [];
        }
      } else {
        console.error("Gagal memuat data opname:", res?.error || res);
        alertStore.warning(
          "Gagal Memuat Data Opname",
          res?.error || "Terjadi kendala saat mengambil daftar stok opname dari server."
        );
        opnameHistory = [];
        pendingOpnameDocs = [];
      }
    } catch (e: any) {
      console.error("Gagal memuat data opname:", e);
      alertStore.warning(
        "Gagal Memuat Data Opname",
        e?.message || "Tidak dapat terhubung ke server saat memuat data stok opname."
      );
    }
  }

  async function loadBundles() {
    if (!networkStore.effectiveOnline) {
      const snap = await loadReadSnapshot<any>(authStore.user?.tenantId, selectedBranchId, "bundles");
      bundles = snap.data;
      bundlesSyncedAt = snap.syncedAt;
      return;
    }
    try {
      const res = await api.erp.getBundles(selectedBranchId);
      if (res?.success) {
        bundles = res.data || [];
        const synced = await saveReadSnapshot(
          authStore.user?.tenantId,
          selectedBranchId,
          "bundles",
          bundles,
          250
        );
        if (synced) bundlesSyncedAt = synced;
      }
    } catch (e: any) {
      console.warn("Gagal memuat paket:", e);
      const snap = await loadReadSnapshot<any>(authStore.user?.tenantId, selectedBranchId, "bundles");
      if (snap.data.length > 0) {
        bundles = snap.data;
        bundlesSyncedAt = snap.syncedAt;
      }
    }
  }

  async function handleBranchChange() {
    const matched = branches.find((b) => b.id === selectedBranchId);
    authStore.setPreferredBranch(selectedBranchId, matched?.name);
    await fetchProducts(true);
    await Promise.all([
      loadOpnameHistory(),
      loadStockLedger(),
      loadBundles(),
      loadDeficitReconciliation()
    ]);
  }

  onMount(async () => {
    selectedBranchId = authStore.getInitialBranchId({ allowAll: false, fallback: "1" });
    await fetchProducts();
    if (networkStore.effectiveOnline) {
      await Promise.all([
        loadOpnameHistory(),
        loadStockLedger(),
        loadBundles(),
        loadDeficitReconciliation()
      ]);
    } else {
      await loadBundles();
    }
  });

  const stokOfflinePolicy = getOfflineRoutePolicy("/store/stok");
  let isActiveTabAllowedOffline = $derived(
    isOfflineTabAllowed("/store/stok", activeTab, networkStore.effectiveOnline)
  );

  // Derived Metrics & Alert Statuses
  let normalizedExpiryDays = $derived(Math.max(1, Math.round(Number(expiryWarningDays) || 90)));

  let expiringBatches = $derived(
    products
      .flatMap((p: any) =>
        (p.batches || []).map((b: any) => ({
          ...b,
          productId: p.id,
          productName: p.name,
          drugClass: p.drugClass,
          baseUnit: p.baseUnit,
          expiryMeta: evaluateExpiryStatus(b.expiryDate, normalizedExpiryDays)
        }))
      )
      .filter((b) => b.batchNumber !== "STOK-AKTIF" && Number(b.stock) > 0 && b.expiryMeta.sisaHari <= normalizedExpiryDays)
      .sort((a, b) => a.expiryMeta.sisaHari - b.expiryMeta.sisaHari)
  );

  let lowStockProducts = $derived(products.filter((p) => getProductTotalStock(p) < 50));
  let branchOpnameHistory = $derived(opnameHistory.filter((item) => item.branchId === selectedBranchId));
  let opnameSummary = $derived(calcOpnameSummary(branchOpnameHistory));

  let totalItemsCount = $derived(products.length);
  let totalInventoryValue = $derived(calculateTotalInventoryValuation(products));

  function guardOnlineAction(actionName: string): boolean {
    if (!networkStore.effectiveOnline) {
      alertStore.toast({
        title: "Butuh Koneksi Internet",
        message: `Aksi "${actionName}" dinonaktifkan sementara saat perangkat offline.`,
        type: "warning",
        duration: 2800
      });
      return false;
    }
    return true;
  }

  // Product Actions
  function openAddProductModal() {
    if (!guardOnlineAction("Tambah Obat Baru")) return;
    editingProductId = null;
    selectedProductForEdit = null;
    isProductModalOpen = true;
  }

  function openEditProductModal(prod: any) {
    if (!guardOnlineAction("Edit Master Obat")) return;
    editingProductId = prod.id;
    selectedProductForEdit = prod;
    isProductModalOpen = true;
  }

  async function handleSaveProductSuccess(savedProd: any, isEdit: boolean) {
    notificationBanner = {
      message: isEdit
        ? `Obat "${savedProd.name}" berhasil diperbarui!`
        : `Obat baru "${savedProd.name}" berhasil ditambahkan ke inventori!`
    };
    await fetchProducts(true);
  }

  async function handleDeleteProduct(prod: any) {
    if (!guardOnlineAction("Hapus Obat")) return;
    const isConfirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus / Nonaktifkan Obat",
      message: `Apakah Anda yakin ingin menghapus atau menonaktifkan obat "${prod.name}"?`,
      confirmText: "Ya, Lanjutkan",
      cancelText: "Batal"
    });
    if (!isConfirmed) return;
    try {
      const res = await api.products.delete(prod.id);
      if (res?.success && res.action === "soft_deleted") {
        const idx = products.findIndex((p) => p.id === prod.id);
        if (idx !== -1) products[idx].isActive = false;
        notificationBanner = { message: `Obat "${prod.name}" dinonaktifkan.` };
      } else {
        products = products.filter((p) => p.id !== prod.id);
        notificationBanner = { message: `Obat "${prod.name}" telah dihapus.` };
      }
    } catch (_) {
      products = products.filter((p) => p.id !== prod.id);
      notificationBanner = { message: `Obat "${prod.name}" telah dihapus.` };
    }
  }

  // Opname & Stock Swap Modal Actions
  function openOpnameModal(productId?: string) {
    if (!guardOnlineAction("Penyesuaian Stok")) return;
    if (!canAdjust) return;
    if (productId) initialOpnameProductId = productId;
    isOpnameModalOpen = true;
  }

  function openStockSwapModal(targetProductId?: string) {
    if (!guardOnlineAction("Tukar Stok")) return;
    if (!canStockSwap) return;
    initialSwapTargetProductId = targetProductId || "";
    isStockSwapModalOpen = true;
  }

  async function handleSaveOpnameSuccess(res: any) {
    notificationBanner = {
      message: res.message || "Penyesuaian stok berhasil disimpan!",
      subtext: "Mutasi tercatat pada Kartu Stok & rekonsiliasi stok minus diperbarui.",
      targetTab: "kartu_stok"
    };
    await Promise.all([
      fetchProducts(true),
      loadStockLedger(),
      loadOpnameHistory(),
      loadDeficitReconciliation()
    ]);
  }

  async function handleSaveStockSwapSuccess(res: any) {
    notificationBanner = {
      message: `Tukar stok ${res?.swapNumber || ""} berhasil diproses!`,
      subtext: res?.targetProductName
        ? `${res.qtyBase} unit dipindahkan ke ${res.targetProductName} & tercatat di Kartu Stok.`
        : "Mutasi tukar stok tercatat pada Kartu Stok kedua produk.",
      targetTab: "kartu_stok"
    };
    await Promise.all([
      fetchProducts(true),
      loadStockLedger(),
      loadDeficitReconciliation()
    ]);
  }
</script>

<div class="space-y-6">
  <!-- HEADER -->
  <StokHeader
    {branches}
    bind:selectedBranchId
    onOpenQrModal={() => {
      if (guardOnlineAction("Stok Opname")) isQrModalOpen = true;
    }}
    onOpenAddProduct={openAddProductModal}
    onBranchChange={handleBranchChange}
  />

  <!-- NOTIFICATION BANNER -->
  <StokFeedbackBanner
    bind:banner={notificationBanner}
    onViewDetail={(targetTab) => {
      activeTab = targetTab;
      notificationBanner = null;
    }}
  />

  <!-- METRIC KPI CARDS -->
  <StokMetricCards
    {totalItemsCount}
    {totalInventoryValue}
    {opnameSummary}
    lowStockCount={lowStockProducts.length}
    expiringBatchesCount={expiringBatches.length}
    hasCriticalExpiry={expiringBatches.some((b) => b.expiryMeta.level === "red")}
    {normalizedExpiryDays}
    {canPerformOpname}
    onAuditClick={() => (activeTab = "riwayat_opname")}
    onAlertClick={() => (activeTab = "ed_defekta")}
  />

  <!-- BANNER PERINGATAN GUDANG: REKONSILIASI STOK MINUS -->
  {#if deficitReconItems.length > 0}
    <div class="p-3.5 sm:p-4 bg-rose-50/80 border-2 border-rose-300 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
      <div class="flex items-start gap-3">
        <div class="p-2 bg-rose-100 rounded-xl text-rose-700 shrink-0 mt-0.5">
          <AlertTriangle class="w-5 h-5 animate-pulse text-rose-600" />
        </div>
        <div>
          <h4 class="text-xs font-black uppercase tracking-wide text-rose-900 flex items-center gap-2 flex-wrap">
            <span>Perhatian: Terdapat {deficitReconItems.length} Obat dengan Saldo Minus</span>
            <span class="px-2 py-0.5 rounded-full text-[9px] bg-rose-200 text-rose-900 font-black border border-rose-300">
              REKONSILIASI STOK MINUS
            </span>
          </h4>
          <p class="text-xs text-rose-800 mt-0.5 leading-relaxed">
            Barang terjual saat saldo sistem 0. Segera <strong>Input Faktur PBF</strong>, atau <strong>Adjust / Opname</strong>, atau <strong>Tukar Stok (Salah SKU)</strong>, <strong>Retur / Transfer Masuk</strong>.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
        <button
          type="button"
          onclick={() => (activeTab = "rekonsiliasi_minus")}
          class="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
        >
          Rekonsiliasi ({deficitReconItems.length})
        </button>
      </div>
    </div>
  {/if}

  <!-- TAB NAVIGATION -->
  <div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar">
    <button
      type="button"
      onclick={() => (activeTab = "katalog")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'katalog' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Layers class="w-4 h-4" />
        <span>Katalog</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'katalog' ? 'bg-brand-blue-50 text-brand-blue-700' : 'bg-slate-100 text-slate-500'}">
          {products.length}
        </span>
      </div>
      {#if activeTab === "katalog"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (activeTab = "kartu_stok")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'kartu_stok' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'kartu_stok', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
    >
      <div class="flex items-center gap-2">
        <ArrowUpDown class="w-4 h-4" />
        <span>Kartu Stok</span>
        {#if !isOfflineTabAllowed('/store/stok', 'kartu_stok', networkStore.effectiveOnline)}
          <Lock class="w-3 h-3 text-amber-500" />
        {/if}
      </div>
      {#if activeTab === "kartu_stok"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (activeTab = "paket")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'paket' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'paket', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
    >
      <div class="flex items-center gap-2">
        <Package class="w-4 h-4 text-purple-600" />
        <span>Bundling</span>
        {#if !isOfflineTabAllowed('/store/stok', 'paket', networkStore.effectiveOnline)}
          <Lock class="w-3 h-3 text-amber-500" />
        {:else}
          <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'paket' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-500'}">
            {bundles.length}
          </span>
        {/if}
      </div>
      {#if activeTab === "paket"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (activeTab = "ed_defekta")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'ed_defekta' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <AlertTriangle class="w-4 h-4 text-amber-500" />
        <span>ED & Defekta</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-red-100 text-brand-red-700 font-bold">
          {lowStockProducts.length + expiringBatches.length}
        </span>
      </div>
      {#if activeTab === "ed_defekta"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    {#if canPerformOpname}
      <button
        type="button"
        onclick={() => (activeTab = "riwayat_opname")}
        class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'riwayat_opname' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'riwayat_opname', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
      >
        <div class="flex items-center gap-2">
          <ClipboardCheck class="w-4 h-4 text-emerald-600" />
          <span>Opname</span>
          {#if !isOfflineTabAllowed('/store/stok', 'riwayat_opname', networkStore.effectiveOnline)}
            <Lock class="w-3 h-3 text-amber-500" />
          {:else if pendingOpnameDocs.length > 0}
            <span class="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-white font-black animate-pulse">
              {pendingOpnameDocs.length} Pending
            </span>
          {:else}
            <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold">
              {opnameHistory.length}
            </span>
          {/if}
        </div>
        {#if activeTab === "riwayat_opname"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    <button
      type="button"
      onclick={() => (activeTab = "rekonsiliasi_minus")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'rekonsiliasi_minus' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/stok', 'rekonsiliasi_minus', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
    >
      <div class="flex items-center gap-2">
        <Boxes class="w-4 h-4 text-rose-600" />
        <span>Rekonsiliasi Stok Minus</span>
        {#if !isOfflineTabAllowed('/store/stok', 'rekonsiliasi_minus', networkStore.effectiveOnline)}
          <Lock class="w-3 h-3 text-amber-500" />
        {:else if deficitReconItems.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-rose-600 text-white font-black animate-pulse">
            {deficitReconItems.length}
          </span>
        {:else}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-500 font-bold">
            0
          </span>
        {/if}
      </div>
      {#if activeTab === "rekonsiliasi_minus"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>
  </div>

  <!-- TAB BODIES -->
  {#if !isActiveTabAllowedOffline}
    <OfflineRestrictedScreen
      isTabOnly={true}
      title="Tab Membutuhkan Koneksi Internet"
      reason={stokOfflinePolicy.offlineNoticeReason}
    />
  {:else if activeTab === "katalog"}
    <TabKatalogObat
      {products}
      {categories}
      {canAdjust}
      onOpenEditProduct={openEditProductModal}
      onOpenOpname={openOpnameModal}
      onDeleteProduct={handleDeleteProduct}
      onViewStockCard={(id) => {
        selectedProductIdForCard = id;
        activeTab = "kartu_stok";
      }}
    />
  {:else if activeTab === "kartu_stok"}
    <TabKartuStok
      {products}
      {ledgerEntries}
      bind:selectedProductIdForCard
      {selectedBranchId}
      {canAdjust}
      {normalizedExpiryDays}
      onOpenOpname={openOpnameModal}
    />
  {:else if activeTab === "paket"}
    <div class="space-y-4">
      {#if !networkStore.effectiveOnline}
        <OfflineSnapshotBanner
          syncedAt={bundlesSyncedAt}
          scopeLabel="Daftar Paket Bundling (Offline Read-Only)"
          detail="Komposisi dan harga paket ditampilkan dari snapshot lokal terakhir. Pembuatan, perubahan, dan penghapusan paket membutuhkan koneksi online."
        />
      {/if}
      <TabPaketBundling
        {bundles}
        {products}
        {selectedBranchId}
        onRefresh={async () => {
          await loadBundles();
          await fetchProducts(true);
        }}
      />
    </div>
  {:else if activeTab === "ed_defekta"}
    <TabDefektaEd
      {lowStockProducts}
      {expiringBatches}
      {normalizedExpiryDays}
      bind:expiryWarningDays
    />
  {:else if activeTab === "riwayat_opname" && canPerformOpname}
    <TabOpnameRekonsiliasi
      {opnameHistory}
      {pendingOpnameDocs}
      {opnameSummary}
      {canPerformOpname}
      onOpenQrModal={() => (isQrModalOpen = true)}
      onReloadOpname={loadOpnameHistory}
      onOpnameCommitted={async () => {
        await Promise.all([
          fetchProducts(true),
          loadOpnameHistory(),
          loadStockLedger(),
          loadDeficitReconciliation()
        ]);
      }}
    />
  {:else if activeTab === "rekonsiliasi_minus"}
    <TabRekonsiliasiStokMinus
      items={deficitReconItems}
      isLoading={isLoadingDeficitRecon}
      {canAdjust}
      {canStockSwap}
      onRefresh={loadDeficitReconciliation}
      onOpenAdjust={openOpnameModal}
      onOpenSwap={openStockSwapModal}
      onViewStockCard={(id) => {
        selectedProductIdForCard = id;
        activeTab = "kartu_stok";
      }}
    />
  {/if}
</div>

<!-- ALL MODALS IN ONE MANAGED CONTAINER -->
<StokModals
  bind:isOpnameModalOpen
  bind:isStockSwapModalOpen
  bind:isQrModalOpen
  bind:isProductModalOpen
  {products}
  {categories}
  {selectedBranchId}
  {canAdjust}
  {canStockSwap}
  {editingProductId}
  {selectedProductForEdit}
  {initialOpnameProductId}
  {initialSwapTargetProductId}
  onSaveProductSuccess={handleSaveProductSuccess}
  onSaveOpnameSuccess={handleSaveOpnameSuccess}
  onSaveStockSwapSuccess={handleSaveStockSwapSuccess}
/>
