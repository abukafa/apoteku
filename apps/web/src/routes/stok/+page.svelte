<script lang="ts">
  import { onMount } from "svelte";
  import {
    Layers,
    ArrowUpDown,
    Package,
    AlertTriangle,
    ClipboardCheck,
    Boxes
  } from "lucide-svelte";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { evaluateExpiryStatus } from "@apoteku/core";

  import type { LedgerEntry, OpnameAdjustmentRecord } from "./types";
  import { getProductTotalStock, parseOpnameHistoryDocs, calcOpnameSummary } from "./utils";

  import StokHeader from "./components/StokHeader.svelte";
  import StokFeedbackBanner from "./components/StokFeedbackBanner.svelte";
  import StokMetricCards from "./components/StokMetricCards.svelte";
  import StokModals from "./components/StokModals.svelte";

  import TabKatalogObat from "./tabs/TabKatalogObat.svelte";
  import TabKartuStok from "./tabs/TabKartuStok.svelte";
  import TabPaketBundling from "./tabs/TabPaketBundling.svelte";
  import TabDefektaEd from "./tabs/TabDefektaEd.svelte";
  import TabOpnameRekonsiliasi from "./tabs/TabOpnameRekonsiliasi.svelte";
  import TabTunggakanFaktur from "./tabs/TabTunggakanFaktur.svelte";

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
  let ledgerEntries = $state<LedgerEntry[]>([]);
  let opnameHistory = $state<OpnameAdjustmentRecord[]>([]);
  let pendingOpnameDocs = $state<any[]>([]);

  let activeTab = $state<"katalog" | "kartu_stok" | "riwayat_opname" | "ed_defekta" | "paket" | "tunggakan_faktur">("katalog");
  let selectedBranchId = $state(
    authStore.user?.branchId && authStore.user.branchId !== "ALL"
      ? authStore.user.branchId
      : "1"
  );
  let selectedProductIdForCard = $state<string>("");
  let expiryWarningDays = $state<number>(90);
  let pendingReconItems = $state<any[]>([]);
  let isLoadingPendingRecon = $state(false);

  const canPerformOpname = $derived(authStore.can("inventory:opname"));
  const canAdjust = $derived(authStore.canAny(["inventory:adjust", "inventory:opname"]));
  const canManageStock = $derived(canAdjust);

  $effect(() => {
    if (!canPerformOpname && activeTab === "riwayat_opname") {
      activeTab = "katalog";
    }
  });

  async function loadPendingReconciliation() {
    isLoadingPendingRecon = true;
    try {
      const res = await api.inventory.getPendingReconciliation(selectedBranchId);
      if (res?.success && Array.isArray(res.data)) {
        pendingReconItems = res.data;
      } else {
        pendingReconItems = [];
      }
    } catch (_) {
      pendingReconItems = [];
    } finally {
      isLoadingPendingRecon = false;
    }
  }

  // Modal triggers
  let isProductModalOpen = $state(false);
  let editingProductId = $state<string | null>(null);
  let selectedProductForEdit = $state<any | null>(null);
  let isOpnameModalOpen = $state(false);
  let initialOpnameProductId = $state<string>("");
  let isQrModalOpen = $state(false);

  let notificationBanner = $state<{
    message: string;
    subtext?: string;
    targetTab?: "kartu_stok" | "riwayat_opname";
  } | null>(null);

  // Data Loading
  async function fetchProducts(force = true) {
    try {
      if (selectedBranchId === "1" && branches.length > 0) {
        selectedBranchId = branches[0].id;
      }
      await mockApi.ensureDataLoaded(selectedBranchId, force);
      const [liveProds, liveBranches] = await Promise.all([
        mockApi.searchProducts({ branchId: selectedBranchId, forceReload: force }),
        mockApi.getBranches()
      ]);
      if (liveBranches && liveBranches.length > 0) {
        branches = liveBranches as any;
        if (
          selectedBranchId === "1" ||
          selectedBranchId === "ALL" ||
          !branches.some((b) => b.id === selectedBranchId)
        ) {
          if (authStore.user?.branchId && authStore.user.branchId !== "ALL" && branches.some((b) => b.id === authStore.user?.branchId)) {
            selectedBranchId = authStore.user.branchId;
          } else if (branches[0]?.id) {
            selectedBranchId = branches[0].id;
          }
        }
      }
      if (liveProds && liveProds.length > 0) {
        products = liveProds as any;
        if (!selectedProductIdForCard && products[0]) {
          selectedProductIdForCard = products[0].id;
        }
      }
    } catch (_) {}
  }

  async function loadStockLedger() {
    try {
      const res = await api.inventory.getLedger({ branchId: selectedBranchId });
      if (res?.success && Array.isArray(res.data)) {
        ledgerEntries = res.data;
      }
    } catch (e) {
      console.error("Gagal memuat kartu stok ledger:", e);
    }
  }

  async function loadOpnameHistory() {
    try {
      const res = await api.inventory.getOpnameHistory({ branchId: selectedBranchId });
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        const parsed = parseOpnameHistoryDocs(res.data);
        opnameHistory = parsed.committed;
        pendingOpnameDocs = parsed.pending;
      } else {
        opnameHistory = [];
        pendingOpnameDocs = [];
      }
    } catch (_) {}
  }

  async function loadBundles() {
    try {
      const res = await api.erp.getBundles(selectedBranchId);
      if (res?.success) {
        bundles = res.data || [];
      }
    } catch (e: any) {
      console.warn("Gagal memuat paket:", e);
    }
  }

  async function handleBranchChange() {
    await fetchProducts(true);
    await Promise.all([
      loadOpnameHistory(),
      loadStockLedger(),
      loadBundles(),
      loadPendingReconciliation()
    ]);
  }

  onMount(async () => {
    if (authStore.user?.branchId && authStore.user.branchId !== "ALL") {
      selectedBranchId = authStore.user.branchId;
    }
    await fetchProducts();
    await Promise.all([
      loadOpnameHistory(),
      loadStockLedger(),
      loadBundles(),
      loadPendingReconciliation()
    ]);
  });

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
  let totalInventoryValue = $derived(
    products.reduce((acc: number, p: any) => {
      const productBatchValue = (p.batches || []).reduce(
        (bAcc: number, b: any) => bAcc + (Number(b.stock) || 0) * (Number(b.buyPrice) || 500),
        0
      );
      return acc + productBatchValue;
    }, 0)
  );

  // Product Actions
  function openAddProductModal() {
    editingProductId = null;
    selectedProductForEdit = null;
    isProductModalOpen = true;
  }

  function openEditProductModal(prod: any) {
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

  // Opname Modal Actions
  function openOpnameModal(productId?: string) {
    if (productId) initialOpnameProductId = productId;
    isOpnameModalOpen = true;
  }

  async function handleSaveOpnameSuccess(res: any) {
    notificationBanner = {
      message: res.message || "Penyesuaian stok berhasil disimpan!",
      subtext: "Mutasi tercatat pada Kartu Stok.",
      targetTab: "kartu_stok"
    };
    await Promise.all([
      fetchProducts(true),
      loadStockLedger(),
      loadOpnameHistory()
    ]);
  }
</script>

<div class="space-y-6">
  <!-- HEADER -->
  <StokHeader
    {branches}
    bind:selectedBranchId
    onOpenQrModal={() => (isQrModalOpen = true)}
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

  <!-- BANNER PERINGATAN GUDANG: TUNGGAKAN INPUT FAKTUR (STOK 0) -->
  {#if pendingReconItems.length > 0}
    <div class="p-3.5 sm:p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
      <div class="flex items-start gap-3">
        <div class="p-2 bg-amber-100 rounded-xl text-amber-800 shrink-0 mt-0.5">
          <AlertTriangle class="w-5 h-5 animate-pulse text-amber-600" />
        </div>
        <div>
          <h4 class="text-xs font-black uppercase tracking-wide text-amber-900 flex items-center gap-2 flex-wrap">
            <span>Perhatian: Terdapat {pendingReconItems.length} Obat Terjual Saat Stok 0</span>
            <span class="px-2 py-0.5 rounded-full text-[9px] bg-amber-200 text-amber-900 font-black border border-amber-300">
              TUNGGAKAN FAKTUR
            </span>
          </h4>
          <p class="text-xs text-amber-800 mt-0.5 leading-relaxed">
            Fisik barang telah dikeluarkan kasir saat transaksi, namun faktur pembelian dari distributor PBF belum diinput ke sistem. <br/> Sistem akan secara otomatis melunasi saldo defisit ini begitu faktur pembelian disimpan.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
        <button
          type="button"
          onclick={() => (activeTab = "tunggakan_faktur")}
          class="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
        >
          Lihat Daftar ({pendingReconItems.length})
        </button>
        <a
          href="/pembelian"
          class="px-3.5 py-1.5 rounded-xl border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 text-xs font-bold transition-colors cursor-pointer"
        >
          Input Faktur PBF
        </a>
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
        <span>Katalog & Master Obat</span>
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
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'kartu_stok' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <ArrowUpDown class="w-4 h-4" />
        <span>Kartu Stok</span>
      </div>
      {#if activeTab === "kartu_stok"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (activeTab = "paket")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'paket' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Package class="w-4 h-4 text-purple-600" />
        <span>Bundling Produk</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'paket' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-500'}">
          {bundles.length}
        </span>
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
        <span>Peringatan ED & Defekta</span>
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
        class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'riwayat_opname' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <ClipboardCheck class="w-4 h-4 text-emerald-600" />
          <span>Opname & Rekonsiliasi</span>
          {#if pendingOpnameDocs.length > 0}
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
      onclick={() => (activeTab = "tunggakan_faktur")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'tunggakan_faktur' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Boxes class="w-4 h-4 text-amber-600" />
        <span>Tunggakan Faktur</span>
        {#if pendingReconItems.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-white font-black animate-pulse">
            {pendingReconItems.length} Minus
          </span>
        {:else}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-500 font-bold">
            0
          </span>
        {/if}
      </div>
      {#if activeTab === "tunggakan_faktur"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>
  </div>

  <!-- TAB BODIES -->
  {#if activeTab === "katalog"}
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
    <TabPaketBundling
      {bundles}
      {products}
      {selectedBranchId}
      onRefresh={async () => {
        await loadBundles();
        await fetchProducts(true);
      }}
    />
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
          loadStockLedger()
        ]);
      }}
    />
  {:else if activeTab === "tunggakan_faktur"}
    <TabTunggakanFaktur
      items={pendingReconItems}
      isLoading={isLoadingPendingRecon}
      onRefresh={loadPendingReconciliation}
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
  bind:isQrModalOpen
  bind:isProductModalOpen
  {products}
  {categories}
  {selectedBranchId}
  {canAdjust}
  {editingProductId}
  {selectedProductForEdit}
  {initialOpnameProductId}
  onSaveProductSuccess={handleSaveProductSuccess}
  onSaveOpnameSuccess={handleSaveOpnameSuccess}
/>
