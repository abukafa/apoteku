<script lang="ts">
  import { onMount } from "svelte";
  import { WifiOff, ShoppingCart } from "lucide-svelte";
  import HeroBanner from "$lib/components/HeroBanner.svelte";
  import KpiCards from "$lib/components/KpiCards.svelte";
  import SalesChart from "$lib/components/SalesChart.svelte";
  import LowStockTable from "$lib/components/LowStockTable.svelte";
  import RecentTransactionsTable from "$lib/components/RecentTransactionsTable.svelte";
  import QuickMenuGrid from "$lib/components/QuickMenuGrid.svelte";
  import NotificationsCard from "$lib/components/NotificationsCard.svelte";
  import Footer from "$lib/components/Footer.svelte";
  import { api } from "$lib/services/api";
  import { formatRupiah, calculateGrowthPercentage } from "@apoteku/core";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { localDb } from "@apoteku/db/client-indexeddb";

  let salesToday = $state("Rp 0");
  let salesTrend = $state("0% dari kemarin");
  let totalTransactions = $state("0");
  let transactionTrend = $state("Transaksi tercatat");
  let lowStockCount = $state("0 item");
  let customerCount = $state("0");
  let customerTrend = $state("Pelanggan terdaftar");

  let chartData = $state<any[]>([]);
  let lowStockItems = $state<any[]>([]);
  let notifications = $state<any[]>([]);
  let recentTransactions = $state<any[]>([]);

  async function loadOfflineDashboardFallback() {
    try {
      const [pendingSales, localProds, localStocks] = await Promise.all([
        localDb.pendingSales.toArray().catch(() => []),
        localDb.products.toArray().catch(() => []),
        localDb.branchStocks.toArray().catch(() => [])
      ]);

      const todayPrefix = new Date().toISOString().slice(0, 10);
      const todayLocalSales = pendingSales.filter(
        (s) => s.createdAt?.startsWith(todayPrefix) && s.payload?.status !== "VOID"
      );
      const totalLocalToday = todayLocalSales.reduce(
        (acc, cur) => acc + Number(cur.payload?.grandTotal || 0),
        0
      );

      salesToday = formatRupiah(totalLocalToday);
      salesTrend = `${pendingSales.filter((s) => s.synced === 0).length} antrean`;
      totalTransactions = String(todayLocalSales.length);
      transactionTrend = "Transaksi lokal";

      const stockMap = new Map<string, number>();
      for (const st of localStocks) {
        stockMap.set(st.productId, (stockMap.get(st.productId) || 0) + Number(st.totalQtyBase || 0));
      }
      const lowLocal = localProds
        .map((p) => ({
          id: p.id,
          name: p.name,
          stock: stockMap.get(p.id) ?? 0,
          unit: p.baseUnit || "PCS"
        }))
        .filter((item) => item.stock < 50)
        .slice(0, 5);
      lowStockCount = `${lowLocal.length} item`;
      lowStockItems = lowLocal;
      customerCount = "-";
      customerTrend = "Butuh koneksi online";
      recentTransactions = pendingSales
        .slice(-5)
        .reverse()
        .map((s) => ({
          id: s.id,
          invoiceNo: s.invoiceNo,
          grandTotal: Number(s.payload?.grandTotal || 0),
          paymentMethod: s.payload?.paymentMethod || "CASH",
          createdAt: s.createdAt,
          customerName: s.payload?.customerName || s.payload?.patientName || "Pelanggan Umum"
        }));
    } catch (err) {
      console.warn("[Dashboard] Gagal memuat ringkasan lokal Dexie:", err);
    }
  }

  async function loadOnlineDashboard() {
    if (!networkStore.effectiveOnline) {
      await loadOfflineDashboardFallback();
      return;
    }

    try {
      const [dashRes, salesRes] = await Promise.all([
        api.erp.getDashboard(),
        api.erp.getSales(5)
      ]);

      if (dashRes?.success && dashRes.data) {
        const { kpi, chartData: chart, lowStockItems: lowStock, notifications: notifs } = dashRes.data;

        const todayVal = Number(kpi.todaySales || 0);
        const yestVal = Number(kpi.yesterdaySales || 0);
        salesToday = formatRupiah(todayVal);

        const diffPct = calculateGrowthPercentage(todayVal, yestVal);
        if (diffPct !== null) {
          salesTrend = `${diffPct >= 0 ? "+" : ""}${diffPct}% dari kemarin`;
        } else if (todayVal > 0) {
          salesTrend = "+100% dari kemarin";
        } else {
          salesTrend = yestVal > 0 ? `Kemarin: ${formatRupiah(yestVal)}` : "Belum ada penjualan";
        }

        const todayTrx = Number(kpi.todayTrxCount || 0);
        const totalTrx = Number(kpi.totalSalesTransactions || 0);
        totalTransactions = todayTrx > 0 ? todayTrx.toLocaleString("id-ID") : totalTrx.toLocaleString("id-ID");
        transactionTrend = todayTrx > 0 ? `${todayTrx} transaksi hari ini` : `${totalTrx} transaksi tersimpan`;

        const lowCount = Number(kpi.lowStockCount || 0);
        lowStockCount = `${lowCount} item`;

        const custVal = Number(kpi.totalCustomers || 0);
        customerCount = custVal.toLocaleString("id-ID");
        customerTrend = "Pelanggan terdaftar";

        if (Array.isArray(chart)) chartData = chart;
        if (Array.isArray(lowStock)) lowStockItems = lowStock;
        if (Array.isArray(notifs)) notifications = notifs;
      }

      if (salesRes?.success && Array.isArray(salesRes.data)) {
        recentTransactions = salesRes.data;
      }
    } catch (err) {
      console.warn("Dashboard fallback ke mode lokal:", err);
      await loadOfflineDashboardFallback();
    }
  }

  onMount(async () => {
    await loadOnlineDashboard();
  });

  $effect(() => {
    if (networkStore.effectiveOnline) {
      loadOnlineDashboard();
    } else {
      loadOfflineDashboardFallback();
    }
  });
</script>

<svelte:head>
  <title>Dashboard &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- 1. HERO BANNER -->
  <HeroBanner />

  {#if !networkStore.effectiveOnline}
    <div class="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-start gap-3">
        <div>
          <p class="text-[11px] text-amber-700">
            <WifiOff class="w-4 h-4 inline mr-2" />
            <span class="text-xs font-bold text-amber-800">Mode Offline: Ringkasan Lokal Dexie</span>
            Data KPI cloud tidak dimuat saat offline. Kasir POS, riwayat lokal, dan katalog stok tetap dapat digunakan normal.
          </p>
        </div>
      </div>
    </div>
  {/if}

  <!-- 2. KPI 4 SUMMARY CARDS -->
  <KpiCards
    {salesToday}
    {salesTrend}
    {totalTransactions}
    {transactionTrend}
    {lowStockCount}
    newCustomers={customerCount}
    {customerTrend}
  />

  <!-- 3. MIDDLE ROW: 3 CARDS (CHART, LOW STOCK, RECENT TRANSACTIONS) -->
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
    <!-- Chart: Grafik Penjualan 7 Hari Terakhir (Span 4) -->
    <div class="lg:col-span-12 xl:col-span-4 flex min-h-0 flex-col">
      <SalesChart {chartData} />
    </div>

    <!-- Table: Stok Menipis (Span 3) -->
    <div class="lg:col-span-5 xl:col-span-3 relative flex min-h-0 flex-col">
      <LowStockTable items={lowStockItems} />
    </div>

    <!-- Table: Transaksi Terbaru (Span 5) -->
    <div class="lg:col-span-7 xl:col-span-5 relative flex min-h-0 flex-col">
      <RecentTransactionsTable {recentTransactions} />
    </div>
  </div>

  <!-- 4. BOTTOM ROW: 2 CARDS (MENU UTAMA & NOTIFIKASI) -->
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
    <!-- Menu Utama: 10 Icon Grid (Span 8) -->
    <div class="lg:col-span-7 xl:col-span-8 flex min-h-0 flex-col">
      <QuickMenuGrid />
    </div>

    <!-- Notifikasi & Pengingat (Span 4) -->
    <div class="lg:col-span-5 xl:col-span-4 relative flex min-h-0 flex-col">
      <NotificationsCard />
    </div>
  </div>

  <!-- 5. FOOTER -->
  <Footer />
</div>
