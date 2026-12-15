<script lang="ts">
  import { onMount } from "svelte";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { loadReadSnapshot, saveReadSnapshot } from "$lib/stores/readSnapshotCache";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import {
    calculateTotalInventoryValuation,
    getOfflineRoutePolicy,
    isOfflineTabAllowed
  } from "@apoteku/core";

  import type { LedgerEntry, OpnameAdjustmentRecord } from "./types";
  import {
    DEFAULT_STOK_CATEGORIES,
    buildExpiringBatches,
    getProductTotalStock,
    parseOpnameHistoryDocs,
    calcOpnameSummary
  } from "./utils";

  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import OfflineSnapshotBanner from "$lib/components/ui/OfflineSnapshotBanner.svelte";
  import StokHeader from "./components/StokHeader.svelte";
  import StokFeedbackBanner from "./components/StokFeedbackBanner.svelte";
  import StokMetricCards from "./components/StokMetricCards.svelte";
  import StokTabsBar, { type StokTabKey } from "./components/StokTabsBar.svelte";
  import StokModals from "./components/StokModals.svelte";

  import TabKatalogObat from "./tabs/TabKatalogObat.svelte";
  import TabKartuStok from "./tabs/TabKartuStok.svelte";
  import TabPaketBundling from "./tabs/TabPaketBundling.svelte";
  import TabDefektaEd from "./tabs/TabDefektaEd.svelte";
  import TabOpnameRekonsiliasi from "./tabs/TabOpnameRekonsiliasi.svelte";
  import TabRekonsiliasiStokMinus from "./tabs/TabRekonsiliasiStokMinus.svelte";

  let products = $state<any[]>([]);
  let categories = $state<any[]>([...DEFAULT_STOK_CATEGORIES]);
  let branches = $state<any[]>([]);
  let bundles = $state<any[]>([]);
  let bundlesSyncedAt = $state<string | null>(null);
  let ledgerEntries = $state<LedgerEntry[]>([]);
  let opnameHistory = $state<OpnameAdjustmentRecord[]>([]);
  let pendingOpnameDocs = $state<any[]>([]);

  type StokTab = StokTabKey;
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

  let expiringBatches = $derived(buildExpiringBatches(products, normalizedExpiryDays));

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

  <!-- TAB NAVIGATION & DEFICIT WARNING BANNER -->
  <StokTabsBar
    {activeTab}
    isOnline={networkStore.effectiveOnline}
    {canPerformOpname}
    catalogCount={products.length}
    bundlesCount={bundles.length}
    edDefektaCount={lowStockProducts.length + expiringBatches.length}
    pendingOpnameCount={pendingOpnameDocs.length}
    opnameHistoryCount={opnameHistory.length}
    deficitCount={deficitReconItems.length}
    onSelectTab={(tab) => (activeTab = tab)}
  />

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
