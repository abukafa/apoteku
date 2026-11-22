<script lang="ts">
  import {
    ShoppingCart,
    Store,
    ArrowUpRight,
    DollarSign,
    FileText,
    Calendar,
    Filter,
    Search,
    Printer,
    CheckCircle2,
    Clock,
    AlertCircle,
    Eye,
    X,
    Truck,
    Users,
    User,
    Stethoscope,
    ChevronRight,
    CreditCard,
    QrCode,
    Banknote,
    Download,
    Ban,
    RotateCcw,
    ShieldAlert,
    PauseCircle,
    AlertTriangle
  } from "lucide-svelte";
  import { goto } from "$app/navigation";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import ThermalReceiptSheet, {
    mapSaleToThermalReceipt,
    triggerThermalPrint,
    type ThermalReceiptData
  } from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import { portal } from "$lib/actions/portal";
  import { onMount, onDestroy } from "svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { formatRupiah } from "@apoteku/core";

  // Master Data & Branch Filter
  const canSelectBranch = $derived(authStore.canSelectBranch);
  let branches = $state<any[]>([]);
  let selectedBranchId = $state(
    authStore.isAllBranches || !authStore.user?.branchId || authStore.user?.branchId === "ALL" || authStore.user?.branchId === "1"
      ? "ALL"
      : authStore.user.branchId
  );

  // Reactive state
  let sales = $state<any[]>([]);
  let isLoading = $state(false);
  let summary = $state({
    totalSalesToday: 0,
    transactionsToday: 0,
    totalPrescriptions: 0,
    unpaidReceivables: 0,
    totalSalesMonth: 0,
    averageBasketSize: 0,
    cashInDrawer: 0
  });

  let activeTab = $state<"SEMUA" | "VOID" | "HOLD" | "VOID_ITEMS">("SEMUA");
  let selectedTypeFilter = $state<string>("ALL");
  let searchQuery = $state("");
  let selectedPaymentFilter = $state<string>("ALL");

  // Paginasi
  let currentPage = $state(1);
  let pageSize = $state(15);

  // Offline Persistent Held Carts (F6 Pending di Kasir POS)
  let localHeldCarts = $state<any[]>([]);
  function loadLocalHeldCarts() {
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem("apoteku_pos_held_carts");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            // Bersihkan draft kosong tanpa item obat
            const valid = parsed.filter(
              (h: any) =>
                (Array.isArray(h.cart) && h.cart.length > 0) ||
                (Array.isArray(h.items) && h.items.length > 0)
            );
            localHeldCarts = valid;
            localStorage.setItem("apoteku_pos_held_carts", JSON.stringify(valid));
          }
        }
      } catch (_) {}
    }
  }

  // Offline Pending Sales dari IndexedDB Dexie
  let localPendingSalesList = $state<any[]>([]);
  async function loadLocalPendingSales() {
    if (typeof window !== "undefined") {
      try {
        const { localDb } = await import("@apoteku/db/client-indexeddb");
        const list = await localDb.pendingSales.toArray();
        if (Array.isArray(list)) localPendingSalesList = list;
      } catch (err) {
        console.warn("[Penjualan] Gagal memuat pendingSales dari IndexedDB:", err);
      }
    }
  }

  // Unified Held Interface (Kasir Lokal F6 + Server DB HOLD)
  interface UnifiedHeldCart {
    id: string;
    refNo: string;
    heldAt: string;
    patientName: string;
    customerName: string;
    customerType: string;
    itemCount: number;
    total: number;
    source: "POS_LOCAL" | "SERVER_DB";
    items: any[];
    rawSale?: any;
  }

  // Voided Line Item Audit Record
  interface VoidedItemAuditRecord {
    id: string;
    transactionId: string;
    invoiceNo: string;
    createdAt: string;
    cashierName: string;
    branchName: string;
    customerName: string;
    productName: string;
    batchNo: string;
    unit: string;
    originalQty: number;
    price: number;
    lostSubtotal: number;
    voidReason: string;
    parentSale: any;
  }

  let selectedHeldCart = $state<UnifiedHeldCart | null>(null);
  let isHeldModalOpen = $state(false);

  function openHeldDetail(h: UnifiedHeldCart) {
    selectedHeldCart = h;
    isHeldModalOpen = true;
  }

  async function loadSalesData(branchId?: string) {
    isLoading = true;
    loadLocalPendingSales().catch(() => {});
    try {
      const targetBranch = branchId ?? selectedBranchId ?? (authStore.isAllBranches ? "ALL" : authStore.user?.branchId);
      const [res, cfRes] = await Promise.all([
        api.erp.getSales(250, targetBranch),
        api.finance.getCashflow(targetBranch).catch(() => null)
      ]);
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        sales = res.data;

        // Hitung metrik dinamis dari data transaksi API
        const totalRev = sales.reduce((acc, cur) => acc + (Number(cur.grandTotal) || 0), 0);
        const resepCount = sales.filter((s) => s.transactionType === "RESEP").length;
        const unpaidTempo = sales
          .filter((s) => s.paymentMethod === "TEMPO" || s.paymentStatus !== "PAID")
          .reduce(
            (acc, cur) =>
              acc + Math.max(0, (Number(cur.grandTotal) || 0) - (Number(cur.paidAmount) || 0)),
            0
          );

        // Penerimaan kas masuk tunai kasir (CASH, RESEP tunai, DP TEMPO)
        const netCashSales = sales.reduce((acc, cur) => {
          if (cur.paymentMethod === "QRIS" || cur.paymentMethod === "TRANSFER" || cur.paymentMethod === "DEBIT") {
            return acc;
          }
          const paid = Number(cur.paidAmount) || 0;
          const change = Number(cur.changeAmount) || 0;
          return acc + Math.max(0, paid - change);
        }, 0);

        // Saldo riil kas laci (memperhitungkan beban operasional/refund jika ada)
        const realKasLaci =
          cfRes?.success && cfRes.data?.kasLaci !== undefined
            ? Number(cfRes.data.kasLaci)
            : netCashSales;

        summary.totalSalesToday = totalRev;
        summary.transactionsToday = sales.length;
        summary.totalPrescriptions = resepCount;
        summary.unpaidReceivables = unpaidTempo;
        summary.totalSalesMonth = totalRev;
        summary.averageBasketSize = sales.length > 0 ? Math.round(totalRev / sales.length) : 0;
        summary.cashInDrawer = realKasLaci;
      } else {
        sales = [];
        summary.totalSalesToday = 0;
        summary.transactionsToday = 0;
        summary.totalPrescriptions = 0;
        summary.unpaidReceivables = 0;
        summary.totalSalesMonth = 0;
        summary.averageBasketSize = 0;
        summary.cashInDrawer =
          cfRes?.success && cfRes.data?.kasLaci !== undefined
            ? Number(cfRes.data.kasLaci)
            : 0;
      }
    } catch (e) {
      console.warn("[Penjualan] Gagal memuat data penjualan dari API:", e);
      sales = [];
    } finally {
      isLoading = false;
    }
  }

  onMount(async () => {
    loadLocalHeldCarts();
    await loadLocalPendingSales();

    // Jika ada transaksi offline yang belum tersinkron ke server, picu sinkronisasi
    if (networkStore.effectiveOnline && networkStore.pendingCount > 0) {
      networkStore.syncPendingSales().then(async () => {
        await loadLocalPendingSales();
        await loadSalesData(selectedBranchId);
      }).catch(() => {});
    }
    try {
      const branchRes = await api.erp.getBranches().catch(() => null);
      const bList = branchRes?.data || (Array.isArray(branchRes) ? branchRes : []);
      if (bList.length > 0) {
        branches = bList;
        if (authStore.isAllBranches || authStore.user?.role === "OWNER" || authStore.user?.role === "SUPERADMIN") {
          selectedBranchId = "ALL";
        } else if (!selectedBranchId || selectedBranchId === "ALL" || selectedBranchId === "1") {
          selectedBranchId = authStore.user?.branchId && bList.some((b: any) => b.id === authStore.user?.branchId)
            ? authStore.user.branchId
            : "ALL";
        }

        const exists = selectedBranchId === "ALL" || bList.some((b: any) => b.id === selectedBranchId);
        if (!exists) {
          selectedBranchId = "ALL";
        }
      }
      await loadSalesData(selectedBranchId);
    } catch (e) {
      console.error("[Penjualan] Error onMount:", e);
      await loadSalesData(selectedBranchId);
    }
  });

  // Modal Detail State
  let selectedTransaction = $state<any | null>(null);
  let isDetailModalOpen = $state(false);

  // 1. Unified Antrean Parkir (F6 Pending di Kasir POS + Server Status HOLD)
  let unifiedHeldList = $derived.by<UnifiedHeldCart[]>(() => {
    const list: UnifiedHeldCart[] = [];
    for (const hc of localHeldCarts) {
      list.push({
        id: hc.id,
        refNo: hc.refNo || "-",
        heldAt: hc.heldAt || "-",
        patientName: hc.patientName || "Pasien Umum",
        customerName: hc.customerName || "Pelanggan Umum",
        customerType: hc.customerType || "UMUM",
        itemCount: Array.isArray(hc.cart) ? hc.cart.length : 0,
        total: Number(hc.total || 0),
        source: "POS_LOCAL",
        items: hc.cart || []
      });
    }
    for (const s of sales) {
      if (s.status === "HOLD") {
        if (selectedBranchId !== "ALL" && s.branchId && s.branchId !== selectedBranchId) {
          continue;
        }
        list.push({
          id: s.id,
          refNo: s.invoiceNo || s.invoiceNumber || "-",
          heldAt: s.createdAt || "-",
          patientName: s.patientName || "Pasien Umum",
          customerName: s.customerName || "Pelanggan Umum",
          customerType: s.transactionType || "UMUM",
          itemCount: Array.isArray(s.items) ? s.items.length : Number(s.itemsCount || 0),
          total: Number(s.grandTotal || 0),
          source: "SERVER_DB",
          items: s.items || [],
          rawSale: s
        });
      }
    }
    return list;
  });

  // Helper pemeriksa apakah suatu baris obat benar-benar dinolkan/di-void di kasir
  function isItemTrulyVoided(it: any): boolean {
    if (!it) return false;
    // 1. Secara eksplisit berstatus isVoided = true
    if (it.isVoided === true) return true;
    // 2. Memiliki catatan alasan void kasir
    if (it.voidReason && typeof it.voidReason === "string" && it.voidReason.trim() !== "") return true;
    // 3. Memiliki kuantitas semula (originalQty) DAN kuantitas saat ini bernilai 0
    const origQty = Number(it.originalQty || 0);
    const hasCurrentQty = it.quantity !== undefined || it.qty !== undefined;
    const currentQty = it.quantity !== undefined ? Number(it.quantity) : Number(it.qty || 0);
    if (origQty > 0 && hasCurrentQty && currentQty === 0) return true;
    return false;
  }

  // Fungsi pembersihan cache transaksi lokal & dummy
  async function cleanLocalSyncCache() {
    if (typeof window !== "undefined") {
      try {
        const { localDb } = await import("@apoteku/db/client-indexeddb");
        const count = await localDb.pendingSales.where("synced").equals(1).delete();
        await loadLocalPendingSales();
        alertStore.toast(`Berhasil membersihkan ${count} riwayat transaksi lokal yang sudah tersinkron.`, "success", "Cache Dibersihkan");
      } catch (e: any) {
        alertStore.toast("Gagal membersihkan cache: " + e.message, "danger", "Error");
      }
    }
  }

  async function resetLocalDummySales() {
    if (typeof window !== "undefined") {
      if (!confirm("Hapus semua data antrean transaksi lokal/dummy di browser ini?")) return;
      try {
        const { localDb } = await import("@apoteku/db/client-indexeddb");
        await localDb.pendingSales.clear();
        localPendingSalesList = [];
        alertStore.toast("Semua antrean transaksi lokal/dummy berhasil direset.", "success", "Reset Selesai");
      } catch (e: any) {
        alertStore.toast("Gagal mereset data lokal: " + e.message, "danger", "Error");
      }
    }
  }

  // 2. Audit Flat List Seluruh Baris Item Obat yang Dinolkan di Kasir
  let allVoidedItems = $derived.by<VoidedItemAuditRecord[]>(() => {
    const records: VoidedItemAuditRecord[] = [];
    const seenItemKeys = new Set<string>();

    // A. Dari Server Database (PostgreSQL)
    for (const sale of sales) {
      if (selectedBranchId !== "ALL" && sale.branchId && sale.branchId !== selectedBranchId) {
        continue;
      }
      if (Array.isArray(sale.items)) {
        for (const it of sale.items) {
          if (isItemTrulyVoided(it)) {
            const key = it.id || `${sale.id}-${it.productId || it.productName}`;
            seenItemKeys.add(key);
            const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
            const price = Number(it.price || it.unitPrice || 0);
            records.push({
              id: key,
              transactionId: sale.id,
              invoiceNo: sale.invoiceNo || sale.invoiceNumber || "-",
              createdAt: sale.createdAt || "-",
              cashierName: sale.cashierName || "Kasir",
              branchName: sale.branchName || "Pusat",
              customerName: sale.customerName || "Umum",
              productName: it.productName || it.name || "Obat",
              batchNo: it.batchNo || "-",
              unit: it.unit || it.unitName || "PCS",
              originalQty: origQty,
              price,
              lostSubtotal: origQty * price,
              voidReason: it.voidReason || "Dinolkan di keranjang kasir",
              parentSale: sale
            });
          }
        }
      }
    }

    // B. Dari IndexedDB Pending Sales Kasir (Offline / Belum selesai sync)
    for (const ps of localPendingSalesList) {
      const p = ps.payload || ps;
      if (selectedBranchId !== "ALL" && p.branchId && p.branchId !== selectedBranchId) {
        continue;
      }
      if (Array.isArray(p.items)) {
        for (const it of p.items) {
          if (isItemTrulyVoided(it)) {
            const key = it.id || `${ps.id || p.invoiceNumber}-${it.productId || it.name}`;
            if (seenItemKeys.has(key)) continue;
            seenItemKeys.add(key);

            const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
            const price = Number(it.unitPrice || it.price || 0);
            const saleDate = ps.createdAt ? new Date(ps.createdAt).toLocaleString("id-ID") : "Baru saja (Lokal)";

            const normalizedParentSale = {
              id: ps.id || "LOCAL-PENDING",
              invoiceNo: ps.invoiceNo || p.invoiceNumber || p.invoiceNo || "INV-OFFLINE",
              invoiceNumber: ps.invoiceNo || p.invoiceNumber || p.invoiceNo || "INV-OFFLINE",
              createdAt: saleDate,
              cashierName: p.cashierName || "Kasir Utama",
              branchName: "Kasir POS (Lokal / Antrean Sync)",
              customerName: p.customerName || p.patientName || "Pelanggan Umum",
              patientName: p.patientName || p.customerName || "Pasien Umum",
              transactionType: p.customerType || "UMUM",
              paymentMethod: p.paymentMethod || "CASH",
              subtotal: p.subtotal || 0,
              grandTotal: p.grandTotal || 0,
              paidAmount: p.cashPaid || p.grandTotal || 0,
              status: p.status || "COMPLETED",
              items: p.items.map((pi: any) => ({
                id: pi.id,
                productName: pi.name || pi.productName || "Obat",
                batchNo: (pi.batches && pi.batches[0]?.batchNo) || "BATCH-REG",
                expDate: (pi.batches && pi.batches[0]?.expiryDate) || "-",
                qty: Number(pi.quantity !== undefined ? pi.quantity : (pi.qty || 0)),
                unit: pi.selectedUnit || pi.unit || "PCS",
                price: Number(pi.unitPrice || pi.price || 0),
                subtotal: Number(pi.subtotal || 0),
                isVoided: Boolean(pi.isVoided || Number(pi.quantity || 0) <= 0),
                originalQty: pi.originalQty || 1,
                voidReason: pi.voidReason || null
              }))
            };

            records.push({
              id: key,
              transactionId: ps.id || "LOKAL-OFFLINE",
              invoiceNo: ps.invoiceNo || p.invoiceNumber || p.invoiceNo || "INV-OFFLINE",
              createdAt: saleDate,
              cashierName: p.cashierName || "Kasir Utama",
              branchName: "Kasir POS (Lokal / Antrean Sync)",
              customerName: p.customerName || p.patientName || "Pelanggan Umum",
              productName: it.name || it.productName || "Obat",
              batchNo: (it.batches && it.batches[0]?.batchNo) || "-",
              unit: it.selectedUnit || it.unit || "PCS",
              originalQty: origQty,
              price,
              lostSubtotal: origQty * price,
              voidReason: it.voidReason || "Dinolkan di keranjang kasir",
              parentSale: normalizedParentSale
            });
          }
        }
      }
    }

    // C. Dari Antrean Parkir / Held Carts Kasir (F6 Pending di Kasir jika ada item dinolkan saat diparkir)
    for (const hc of localHeldCarts) {
      if (Array.isArray(hc.cart)) {
        for (const it of hc.cart) {
          if (isItemTrulyVoided(it)) {
            const key = `held-${hc.id}-${it.productId || it.name}`;
            if (seenItemKeys.has(key)) continue;
            seenItemKeys.add(key);

            const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
            const price = Number(it.unitPrice || it.price || 0);

            const normalizedHeldSale = {
              id: hc.id,
              invoiceNo: `HOLD: ${hc.refNo || hc.id}`,
              invoiceNumber: `HOLD: ${hc.refNo || hc.id}`,
              createdAt: hc.heldAt || "Parkir Kasir",
              cashierName: "Kasir (Parkir)",
              branchName: "Kasir POS (F6 Parkir)",
              customerName: hc.customerName || hc.patientName || "Pelanggan Umum",
              patientName: hc.patientName || "Pasien Umum",
              transactionType: hc.customerType || "UMUM",
              paymentMethod: "HOLD",
              subtotal: hc.total || 0,
              grandTotal: hc.total || 0,
              paidAmount: 0,
              status: "HOLD",
              items: hc.cart.map((hi: any) => ({
                id: hi.id,
                productName: hi.name || hi.productName || "Obat",
                batchNo: "-",
                expDate: "-",
                qty: Number(hi.quantity || 0),
                unit: hi.selectedUnit || hi.unit || "PCS",
                price: Number(hi.unitPrice || hi.price || 0),
                subtotal: Number(hi.subtotal || 0),
                isVoided: Boolean(hi.isVoided || Number(hi.quantity || 0) <= 0),
                originalQty: hi.originalQty || 1,
                voidReason: hi.voidReason || null
              }))
            };

            records.push({
              id: key,
              transactionId: hc.id,
              invoiceNo: `HOLD: ${hc.refNo || hc.id}`,
              createdAt: hc.heldAt || "Parkir Kasir",
              cashierName: "Kasir (Parkir)",
              branchName: "Kasir POS (F6 Parkir)",
              customerName: hc.customerName || hc.patientName || "Pelanggan Umum",
              productName: it.name || it.productName || "Obat",
              batchNo: "-",
              unit: it.selectedUnit || it.unit || "PCS",
              originalQty: origQty,
              price,
              lostSubtotal: origQty * price,
              voidReason: it.voidReason || "Dinolkan saat transaksi diparkir",
              parentSale: normalizedHeldSale
            });
          }
        }
      }
    }

    return records;
  });

  // Hitung jumlah transaksi aktif (non-void, non-hold)
  let activeSalesCount = $derived(
    sales.filter((s) => {
      if (selectedBranchId !== "ALL" && s.branchId && s.branchId !== selectedBranchId) return false;
      return s.status !== "VOID" && s.status !== "HOLD";
    }).length
  );

  // Hitung jumlah VOID sales
  let voidedSalesCount = $derived(
    sales.filter((s) => {
      if (selectedBranchId !== "ALL" && s.branchId && s.branchId !== selectedBranchId) return false;
      return s.status === "VOID";
    }).length
  );

  // Filtered sales derived (untuk tab transaksi faktur)
  let filteredSales = $derived(
    sales.filter((item) => {
      // Branch filter check
      if (selectedBranchId !== "ALL" && item.branchId && item.branchId !== selectedBranchId) {
        return false;
      }
      // Tab filter
      if (activeTab === "VOID") {
        if (item.status !== "VOID") return false;
      } else if (activeTab === "HOLD" || activeTab === "VOID_ITEMS") {
        return false;
      } else {
        if (item.status === "HOLD") return false;
      }
      // Jenis Transaksi dropdown filter
      if (selectedTypeFilter !== "ALL" && item.transactionType !== selectedTypeFilter) {
        return false;
      }
      // Payment filter
      if (selectedPaymentFilter !== "ALL" && item.paymentMethod !== selectedPaymentFilter) {
        return false;
      }
      // Search query
      if (searchQuery.trim() !== "") {
        const query = searchQuery.toLowerCase();
        const matchesInvoice = (item.invoiceNo || item.invoiceNumber || "").toLowerCase().includes(query);
        const matchesCustomer = (item.customerName || "").toLowerCase().includes(query);
        const matchesPatient = item.patientName?.toLowerCase().includes(query) ?? false;
        const matchesCashier = (item.cashierName || "").toLowerCase().includes(query);
        const matchesBranch = (item.branchName || "").toLowerCase().includes(query);
        const matchesVoid = (item.voidReason || "").toLowerCase().includes(query);
        return matchesInvoice || matchesCustomer || matchesPatient || matchesCashier || matchesBranch || matchesVoid;
      }
      return true;
    })
  );

  // Filtering & Pagination untuk Audit Item Dinolkan
  let filteredVoidedItems = $derived(
    allVoidedItems.filter((rec) => {
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        return (
          rec.invoiceNo.toLowerCase().includes(q) ||
          rec.productName.toLowerCase().includes(q) ||
          rec.cashierName.toLowerCase().includes(q) ||
          rec.voidReason.toLowerCase().includes(q) ||
          rec.customerName.toLowerCase().includes(q)
        );
      }
      return true;
    })
  );
  let totalVoidedItemsPages = $derived(Math.max(1, Math.ceil(filteredVoidedItems.length / pageSize)));
  let paginatedVoidedItems = $derived(
    filteredVoidedItems.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  );
  let totalVoidedItemsLost = $derived(
    filteredVoidedItems.reduce((acc, c) => acc + c.lostSubtotal, 0)
  );

  // Filtering & Pagination untuk Antrean HOLD
  let filteredHeldList = $derived(
    unifiedHeldList.filter((rec) => {
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        return (
          rec.refNo.toLowerCase().includes(q) ||
          rec.patientName.toLowerCase().includes(q) ||
          rec.customerName.toLowerCase().includes(q)
        );
      }
      return true;
    })
  );
  let totalHeldPages = $derived(Math.max(1, Math.ceil(filteredHeldList.length / pageSize)));
  let paginatedHeldList = $derived(
    filteredHeldList.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  );
  let totalHeldNominal = $derived(
    filteredHeldList.reduce((acc, c) => acc + c.total, 0)
  );

  // Sorting state
  let sortKey = $state<string>("createdAt");
  let sortDirection = $state<SortDirection>("desc");

  function handleSort(state: SortState) {
    sortKey = state.key;
    sortDirection = state.direction;
    currentPage = 1;
  }

  let sortedSales = $derived.by(() => {
    if (!sortKey || !sortDirection) return filteredSales;
    const copy = [...filteredSales];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (sortKey) {
        case "invoiceNo":
          valA = a.invoiceNo || a.invoiceNumber;
          valB = b.invoiceNo || b.invoiceNumber;
          break;
        case "createdAt":
          valA = a.createdAt;
          valB = b.createdAt;
          type = "date";
          break;
        case "customerName":
          valA = a.customerName;
          valB = b.customerName;
          break;
        case "transactionType":
          valA = a.transactionType;
          valB = b.transactionType;
          break;
        case "grandTotal":
          valA = Number(a.grandTotal || 0);
          valB = Number(b.grandTotal || 0);
          type = "number";
          break;
        case "paymentStatus":
          valA = a.paymentStatus;
          valB = b.paymentStatus;
          break;
        default:
          valA = a[sortKey];
          valB = b[sortKey];
      }
      return compareTableValues(valA, valB, sortDirection, type);
    });
  });

  let totalPages = $derived(Math.max(1, Math.ceil(sortedSales.length / pageSize)));
  let paginatedSales = $derived(
    sortedSales.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  );

  function handleTabChange(tab: typeof activeTab) {
    activeTab = tab;
    currentPage = 1;
  }

  // Total filtered nominal
  let totalFilteredNominal = $derived(
    filteredSales.reduce((acc, curr) => acc + (Number(curr.grandTotal) || 0), 0)
  );

  function openDetail(trx: any) {
    selectedTransaction = trx;
    isDetailModalOpen = true;
  }

  // State Cetak Ulang Struk Thermal ESC/POS
  let activeReprintReceipt = $state<ThermalReceiptData | null>(null);
  let cleanupPrintListener: (() => void) | null = null;

  onDestroy(() => {
    cleanupPrintListener?.();
  });

  async function handleReprintThermal(trx: any) {
    if (!trx) return;
    cleanupPrintListener?.();
    activeReprintReceipt = mapSaleToThermalReceipt(trx);
    cleanupPrintListener = await triggerThermalPrint(() => {
      activeReprintReceipt = null;
    });
  }

  // Hak Akses Fitur Khusus Penjualan
  const canVoidSale = $derived(authStore.can("sales:void"));
  const canRefund = $derived(authStore.can("sales:refund") || authStore.can("returns:customer:process"));
  const isCashier = $derived(authStore.user?.role === "CASHIER");

  // State Modal Void Transaksi
  let isVoidModalOpen = $state(false);
  let transactionToVoid = $state<any>(null);
  let voidReason = $state("");
  let isSubmittingVoid = $state(false);

  function openVoidModal(trx: any) {
    transactionToVoid = trx;
    voidReason = "";
    isVoidModalOpen = true;
  }

  async function handleConfirmVoid() {
    if (!transactionToVoid) return;
    if (!voidReason.trim()) {
      alertStore.toast("Alasan pembatalan (void) wajib diisi", "danger");
      return;
    }

    isSubmittingVoid = true;
    try {
      const res = await api.erp.voidSale(transactionToVoid.id, voidReason);
      if (res?.success) {
        alertStore.toast(res.message || "Nota penjualan berhasil dibatalkan (VOID)", "success");
        isVoidModalOpen = false;
        if (selectedTransaction?.id === transactionToVoid.id) {
          selectedTransaction = {
            ...selectedTransaction,
            status: "VOID",
            paymentStatus: "VOID",
            voidReason,
            voidedAt: new Date().toISOString()
          };
        }
        await loadSalesData(selectedBranchId);
      } else {
        alertStore.toast(res?.error || "Gagal membatalkan nota", "danger");
      }
    } catch (e: any) {
      alertStore.toast(e.message || "Terjadi kesalahan sistem", "danger");
    } finally {
      isSubmittingVoid = false;
    }
  }

  function handleGoToReturn(trx: any) {
    if (typeof window !== "undefined") {
      goto(`/retur?invoice=${encodeURIComponent(trx.invoiceNo || trx.invoiceNumber || "")}`);
    }
  }
</script>

<svelte:head>
  <title>Penjualan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <PageHeader
    title="Riwayat Penjualan"
    subtitle="Monitoring transaksi kasir POS dan penjualan."
    icon={ShoppingCart}
    breadcrumbs={[{ label: "Penjualan" }]}
  >
    {#snippet actions()}
      <div class="grid grid-rows-2 sm:justify-items-end gap-2">
        <div class="flex justify-end gap-2">
          <button
            type="button"
            onclick={() => alertStore.toast("Mengunduh rekapan data penjualan format CSV / Excel...", "info", "Ekspor Data")}
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs"
          >
            <Download class="w-4 h-4 text-slate-500" />
            <span class="hidden sm:inline">Ekspor CSV</span>
          </button>

          <!-- CTA BUTTON MENUJU KASIR POS STANDALONE FULLSCREEN -->
          <a
            href="/pos"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg active:scale-95 group"
          >
            <Store class="w-4 h-4 transition-transform group-hover:scale-110" />
            <span>Buka Kasir POS</span>
            <ArrowUpRight class="w-4 h-4 opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </a>
        </div>
        
        <!-- Branch selector (for Multi-branch User) or locked badge (for Single Branch Staff) -->
        {#if authStore.canSelectBranch}
          <div class="w-56">
            <Select
              value={selectedBranchId}
              onchange={(val) => {
                selectedBranchId = val;
                currentPage = 1;
                loadSalesData(val);
              }}
              options={[
                { value: "ALL", label: "Semua Cabang Apotek" },
                ...branches.map((b) => ({ value: b.id, label: b.name }))
              ]}
            />
          </div>
        {:else}
          <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
            <Store class="w-3.5 h-3.5 text-brand-blue" />
            <span>{authStore.user?.branchName || branches.find((b) => b.id === selectedBranchId)?.name || (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")}</span>
          </div>
        {/if}
      </div>
    {/snippet}
  </PageHeader>

  <!-- METRIC CARDS (Disembunyikan untuk Petugas Kasir) -->
  {#if !isCashier}
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <MetricCard
        title="Penjualan Hari Ini"
        value={formatRupiah(summary.totalSalesToday)}
        subtext={`Saldo Kasir: ${formatRupiah(summary.cashInDrawer)}`}
        icon={DollarSign}
        variant="brand"
      />
      <MetricCard
        title="Resep Dokter"
        value={`${summary.totalPrescriptions} Resep`}
        subtext="Klinis (Tuslah & Embalase)"
        icon={Stethoscope}
        variant="brand"
      />
      <MetricCard
        title="Piutang (Tempo)"
        value={formatRupiah(summary.unpaidReceivables)}
        subtext="Klinik, Bidan, & Pasien"
        icon={Clock}
        variant="warning"
      />
      <MetricCard
        title="Omzet Bulan Ini"
        value={formatRupiah(summary.totalSalesMonth)}
        subtext={`Rata-rata: ${formatRupiah(summary.averageBasketSize)}`}
        icon={ShoppingCart}
        variant="success"
      />
    </div>
  {/if}

  <!-- TAB NAVIGASI UTAMA (FOKUS OPERASIONAL & AUDIT) -->
  <div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto pb-1 no-scrollbar">
    <!-- TAB 1: BUKU CATATAN PENJUALAN -->
    <button
      type="button"
      onclick={() => handleTabChange("SEMUA")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'SEMUA' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <ShoppingCart class="w-4 h-4" />
        <span>Buku Catatan Penjualan</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] {activeTab === 'SEMUA' ? 'bg-brand-blue-50 text-brand-blue-700 font-bold' : 'bg-slate-100 text-slate-500'}">
          {activeSalesCount}
        </span>
      </div>
      {#if activeTab === "SEMUA"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <div class="h-5 w-px bg-slate-300 mx-1 shrink-0 self-center"></div>

    <!-- TAB AUDIT: VOID TRANSAKSI -->
    <button
      type="button"
      onclick={() => handleTabChange("VOID")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'VOID' ? 'text-red-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Ban class="w-4 h-4 text-red-600" />
        <span>Void (Dibatalkan)</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {activeTab === 'VOID' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-slate-100 text-slate-500'}">
          {voidedSalesCount}
        </span>
      </div>
      {#if activeTab === "VOID"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-red-600 rounded-full"></div>
      {/if}
    </button>

    <!-- TAB AUDIT: ANTREAN PENDING (HOLD) -->
    <button
      type="button"
      onclick={() => handleTabChange("HOLD")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'HOLD' ? 'text-amber-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <PauseCircle class="w-4 h-4 text-amber-600" />
        <span>Antrean Pending (Hold)</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {activeTab === 'HOLD' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-500'}">
          {unifiedHeldList.length}
        </span>
      </div>
      {#if activeTab === "HOLD"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-600 rounded-full"></div>
      {/if}
    </button>

    <!-- TAB AUDIT: VOID ITEMS (ITEM DINOLKAN DI KASIR) -->
    <button
      type="button"
      onclick={() => handleTabChange("VOID_ITEMS")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'VOID_ITEMS' ? 'text-purple-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <ShieldAlert class="w-4 h-4 text-purple-600" />
        <span>Audit Item Nol</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {activeTab === 'VOID_ITEMS' ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'bg-slate-100 text-slate-500'}">
          {allVoidedItems.length}
        </span>
      </div>
      {#if activeTab === "VOID_ITEMS"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-600 rounded-full"></div>
      {/if}
    </button>
  </div>

  <!-- TAB KONTEN: 1. AUDIT ITEM DINOLKAN DI KASIR -->
  {#if activeTab === "VOID_ITEMS"}
    <DataTable
      title="Log Item Nol di Kasir"
      subtitle="Riwayat baris obat yang dinolkan di keranjang belanja"
      searchPlaceholder="Cari nama obat dinolkan, no faktur nota, kasir, atau alasan..."
      bind:searchValue={searchQuery}
      totalCount={filteredVoidedItems.length}
      currentPage={currentPage}
      totalPages={totalVoidedItemsPages}
      pageSize={pageSize}
      onPageChange={(p) => (currentPage = p)}
      onSearchChange={() => (currentPage = 1)}
      isLoading={isLoading}
      emptyText="Belum ada riwayat baris obat yang dinolkan di kasir."
      emptyIcon={ShieldAlert}
    >
      {#snippet titleContent()}
        <div class="flex items-center justify-between w-full flex-wrap gap-2">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
              <ShieldAlert class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <span>Log Item Nol di Kasir</span>
                <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
                  {filteredVoidedItems.length} Baris Dinolkan
                </span>
              </h3>
              <p class="text-[11px] text-slate-500 font-medium">Item batal dibeli namun tersimpan di riwayat audit internal</p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={cleanLocalSyncCache}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-semibold shadow-xs cursor-pointer transition-colors"
              title="Bersihkan antrean offline yang sudah tersinkron ke server"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              <span>Bersihkan Cache Sinkron</span>
            </button>
            <button
              type="button"
              onclick={resetLocalDummySales}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100/60 text-rose-700 text-xs font-semibold shadow-xs cursor-pointer transition-colors"
              title="Hapus seluruh antrean data lokal / transaksi uji coba dari browser"
            >
              <Ban class="w-3.5 h-3.5" />
              <span>Hapus Data Uji Lokal</span>
            </button>
          </div>
        </div>
      {/snippet}

      {#snippet header()}
        <th class="py-3 px-4 text-left">Faktur</th>
        <th class="py-3 px-4 text-left">Kasir</th>
        <th class="py-3 px-4 text-left">Obat</th>
        <th class="py-3 px-4 text-center">Qty</th>
        <th class="py-3 px-4 text-right">Nilai</th>
        <th class="py-3 px-4 text-left">Alasan</th>
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#each paginatedVoidedItems as rec}
          <tr class="hover:bg-purple-50/40 transition-colors">
            <td class="py-3 px-4 max-w-[140px]">
              <div class="font-mono font-bold text-slate-900 truncate">{rec.invoiceNo}</div>
              <div class="text-[11px] text-slate-500">{rec.createdAt}</div>
              {#if rec.branchName}
                <div class="text-[10px] text-brand-blue font-semibold truncate flex items-center gap-1 mt-0.5">
                  <Store class="w-3 h-3 flex-shrink-0" />
                  <span>{rec.branchName}</span>
                </div>
              {/if}
            </td>
            <td class="py-3 px-4">
              <div class="text-xs font-bold text-slate-800 flex items-center gap-1">
                <User class="w-3 h-3 text-slate-400 shrink-0" />
                <span>{rec.cashierName}</span>
              </div>
              <div class="text-[11px] text-slate-500 mt-0.5 truncate max-w-[130px]">{rec.customerName}</div>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900">{rec.productName}</div>
              <div class="text-[11px] font-mono text-slate-400">Batch: {rec.batchNo}</div>
            </td>
            <td class="py-3 px-4 text-center">
              <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-xs font-bold">
                <span class="line-through text-slate-400 font-mono">{rec.originalQty}</span>
                <span class="text-slate-400">&rarr;</span>
                <span class="text-rose-600 font-mono">0 {rec.unit}</span>
              </div>
            </td>
            <td class="py-3 px-4 text-right font-mono">
              <div class="font-bold text-rose-600">{formatRupiah(rec.lostSubtotal)}</div>
              <div class="text-[10px] text-slate-400">@ {formatRupiah(rec.price)}</div>
            </td>
            <td class="py-3 px-4 max-w-[200px]">
              <div class="text-xs text-slate-700 italic bg-slate-50 p-1.5 rounded border border-slate-100 truncate" title={rec.voidReason}>
                "{rec.voidReason}"
              </div>
            </td>
            <td class="py-3 px-4 text-center">
              <button
                type="button"
                onclick={() => openDetail(rec.parentSale)}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue transition-colors cursor-pointer"
                title="Lihat Nota Induk Transaksi"
              >
                <Eye class="w-4 h-4" />
              </button>
            </td>
          </tr>
        {/each}
      {/snippet}

      {#snippet footerSummary()}
        <tr>
          <td colspan="4" class="py-3 px-4 text-slate-600 uppercase text-[11px] tracking-wider text-right font-semibold">
            Total Nilai Obat Dinolkan Terfilter:
          </td>
          <td class="py-3 px-4 text-right font-black text-rose-600 font-mono text-sm">
            {formatRupiah(totalVoidedItemsLost)}
          </td>
          <td colspan="3"></td>
        </tr>
      {/snippet}
    </DataTable>

  <!-- TAB KONTEN: 2. ANTREAN KASIR DIPARKIR (PENDING / HOLD) -->
  {:else if activeTab === "HOLD"}
    <DataTable
      title="Daftar Antrean Kasir Diparkir (Pending / Hold)"
      subtitle="Monitoring antrean pelanggan yang dipending sementara (F6) dan siap dipanggil kembali (F7)"
      searchPlaceholder="Cari no. ref antrean, nama pelanggan, atau pasien..."
      bind:searchValue={searchQuery}
      totalCount={filteredHeldList.length}
      currentPage={currentPage}
      totalPages={totalHeldPages}
      pageSize={pageSize}
      onPageChange={(p) => (currentPage = p)}
      onSearchChange={() => (currentPage = 1)}
      isLoading={isLoading}
      emptyText="Tidak ada antrean kasir yang sedang diparkir / pending."
      emptyIcon={PauseCircle}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
            <PauseCircle class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Antrean Kasir Diparkir (Pending / Hold)</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/60">
                {filteredHeldList.length} Antrean
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Antrean yang dipending kasir untuk melayani antrean lain terlebih dahulu</p>
          </div>
        </div>
      {/snippet}

      {#snippet header()}
        <th class="py-3 px-4 text-left">No.</th>
        <th class="py-3 px-4 text-left">Waktu</th>
        <th class="py-3 px-4 text-left">Pelanggan</th>
        <th class="py-3 px-4 text-center">Transaksi</th>
        <th class="py-3 px-4 text-center">Item</th>
        <th class="py-3 px-4 text-right">Tagihan</th>
        <th class="py-3 px-4 text-center">Penyimpanan</th>
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#each paginatedHeldList as h}
          <tr class="hover:bg-amber-50/40 transition-colors">
            <td class="py-3 px-4 max-w-[140px]">
              <div class="font-mono font-bold text-amber-900 truncate">{h.refNo}</div>
              <div class="text-[10px] text-slate-400 font-mono">ID: {h.id}</div>
            </td>
            <td class="py-3 px-4">
              <div class="text-xs font-semibold text-slate-800 flex items-center gap-1">
                <Clock class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{h.heldAt}</span>
              </div>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-800">{h.customerName}</div>
              {#if h.patientName && h.patientName !== h.customerName}
                <div class="text-[11px] text-brand-blue flex items-center gap-1 mt-0.5">
                  <Stethoscope class="w-3 h-3 shrink-0" />
                  <span>{h.patientName}</span>
                </div>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 uppercase border border-slate-200">
                {h.customerType}
              </span>
            </td>
            <td class="py-3 px-4 text-center font-bold font-mono text-slate-800">
              {h.itemCount} Item
            </td>
            <td class="py-3 px-4 text-right font-mono font-bold text-slate-900">
              {formatRupiah(h.total)}
            </td>
            <td class="py-3 px-4 text-center">
              {#if h.source === "POS_LOCAL"}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Kasir POS (Offline)
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  Server DB
                </span>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <div class="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onclick={() => openHeldDetail(h)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-amber-700 transition-colors cursor-pointer"
                  title="Lihat Keranjang Diparkir"
                >
                  <Eye class="w-4 h-4" />
                </button>
                <a
                  href="/pos?recallId={encodeURIComponent(h.id)}"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors shadow-2xs"
                  title="Buka Kasir POS untuk Recall Antrean (F7)"
                >
                  <span>Panggil di Kasir</span>
                  <ArrowUpRight class="w-3.5 h-3.5" />
                </a>
              </div>
            </td>
          </tr>
        {/each}
      {/snippet}

      {#snippet footerSummary()}
        <tr>
          <td colspan="5" class="py-3 px-4 text-slate-600 uppercase text-[11px] tracking-wider text-right font-semibold">
            Total Estimasi Antrean Diparkir:
          </td>
          <td class="py-3 px-4 text-right font-black text-amber-700 font-mono text-sm">
            {formatRupiah(totalHeldNominal)}
          </td>
          <td colspan="2"></td>
        </tr>
      {/snippet}
    </DataTable>

  <!-- TAB KONTEN: 3. BUKU CATATAN PENJUALAN REGULER & VOID TRANSAKSI -->
  {:else}
    <DataTable
      title={activeTab === "VOID" ? "Daftar Transaksi Dibatalkan (VOID)" : "Buku Catatan Penjualan"}
      subtitle={activeTab === "VOID" ? "Monitoring nota penjualan kasir yang dibatalkan oleh otorisator / admin" : "Monitoring transaksi kasir POS, resep klinik, dan delivery"}
      searchPlaceholder={activeTab === "VOID" ? "Cari nomor nota void, alasan pembatalan, kasir, atau pelanggan..." : "Cari nomor faktur nota, nama pelanggan/pasien, atau nama kasir..."}
      bind:searchValue={searchQuery}
      totalCount={filteredSales.length}
      currentPage={currentPage}
      totalPages={totalPages}
      pageSize={pageSize}
      onPageChange={(p) => (currentPage = p)}
      onSearchChange={() => (currentPage = 1)}
      isLoading={isLoading}
      emptyText={activeTab === "VOID" ? "Tidak ada riwayat transaksi yang dibatalkan (VOID)." : "Tidak ada transaksi penjualan yang cocok dengan filter pencarian."}
      emptyIcon={activeTab === "VOID" ? Ban : ShoppingCart}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          {#if activeTab === "VOID"}
            <div class="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
              <Ban class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <span>Daftar Transaksi Dibatalkan (VOID)</span>
                <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200/60">
                  {filteredSales.length} Nota Void
                </span>
              </h3>
              <p class="text-[11px] text-slate-500 font-medium">Monitoring nota yang dibatalkan kasir dan stok yang dikembalikan ke rak</p>
            </div>
          {:else}
            <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
              <ShoppingCart class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <span>Buku Catatan Penjualan</span>
                <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
                  {filteredSales.length} Transaksi
                </span>
              </h3>
              <p class="text-[11px] text-slate-500 font-medium">Monitoring transaksi kasir POS, resep klinik, dan delivery</p>
            </div>
          {/if}
        </div>
      {/snippet}

      {#snippet filters()}
        {#if activeTab !== "VOID"}
          <div class="flex items-center gap-2 text-xs">
            <!-- Filter Jenis Transaksi Dropdown -->
            <Select
              bind:value={selectedTypeFilter}
              onchange={() => (currentPage = 1)}
              size="sm"
              align="right"
              options={[
                { value: "ALL", label: "Semua Jenis Transaksi" },
                { value: "UMUM", label: "Umum / OTC Bebas" },
                { value: "RESEP", label: "Resep Dokter & Racikan" },
                { value: "GROSIR", label: "Grosir & Bidan" },
                { value: "TEMPO", label: "Piutang / Kredit Tempo" },
                { value: "DELIVERY", label: "Layanan Antar / Delivery" }
              ]}
            />

            <!-- Filter Pembayaran -->
            <Select
              bind:value={selectedPaymentFilter}
              onchange={() => (currentPage = 1)}
              size="sm"
              align="right"
              options={[
                { value: "ALL", label: "Semua Pembayaran" },
                { value: "CASH", label: "Tunai (Cash)" },
                { value: "QRIS", label: "QRIS Dinamis" },
                { value: "TRANSFER", label: "Transfer Bank" },
                { value: "DEBIT", label: "Kartu Debit" },
                { value: "TEMPO", label: "Kredit Tempo" }
              ]}
            />
          </div>
        {/if}
      {/snippet}

      {#snippet header()}
        <SortableTh key="invoiceNo" label="Faktur" {sortKey} {sortDirection} onsort={handleSort} />
        <SortableTh key="createdAt" label="Waktu & Kasir" {sortKey} {sortDirection} onsort={handleSort} />
        <SortableTh key="customerName" label="Pelanggan / Pasien" {sortKey} {sortDirection} onsort={handleSort} />
        <SortableTh key="transactionType" label="Jenis" align="center" {sortKey} {sortDirection} onsort={handleSort} />
        <SortableTh key="grandTotal" label={activeTab === "VOID" ? "Nilai Batal" : "Total"} align="right" dataType="currency" {sortKey} {sortDirection} onsort={handleSort} />
        <SortableTh key="paymentStatus" label="Status" align="center" {sortKey} {sortDirection} onsort={handleSort} />
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#each paginatedSales as trx}
          <tr class="hover:bg-blue-50/40 transition-colors {trx.status === 'VOID' ? 'bg-red-50/20' : ''}">
            <!-- No Faktur -->
            <td class="py-3.5 px-4 max-w-[140px]">
              <div class="font-mono font-bold {trx.status === 'VOID' ? 'text-red-900' : 'text-slate-900'} truncate">{trx.invoiceNo}</div>
              <div class="text-[11px] text-slate-400 font-mono">{trx.itemsCount} Item</div>
              {#if (selectedBranchId === "ALL" || canSelectBranch) && trx.branchName}
                <div class="text-[10px] text-brand-blue font-semibold truncate flex items-center gap-1 mt-0.5" title={trx.branchName}>
                  <Store class="w-3 h-3 flex-shrink-0" />
                  <span>{trx.branchName}</span>
                </div>
              {/if}
            </td>

            <!-- Waktu & Kasir -->
            <td class="py-3.5 px-4">
              <div class="font-medium text-slate-800 text-xs">{trx.createdAt}</div>
              <div class="text-[11px] text-slate-700 font-semibold flex items-center gap-1 mt-0.5">
                <User class="w-3 h-3 text-slate-400 flex-shrink-0" />
                <span>{trx.cashierName || "Kasir"}</span>
              </div>
              {#if trx.status === "VOID" && trx.voidedByName}
                <div class="text-[10px] text-red-600 font-semibold">
                  Di-void oleh: {trx.voidedByName}
                </div>
              {:else if trx.cashierShift}
                <div class="text-[10px] text-slate-400">{trx.cashierShift}</div>
              {/if}
            </td>

            <!-- Pelanggan / Pasien -->
            <td class="py-3.5 px-4">
              <div class="font-bold text-slate-800">{trx.customerName}</div>
              {#if trx.patientName}
                <div class="text-[11px] text-brand-blue flex items-center gap-1 mt-0.5">
                  <Stethoscope class="w-3 h-3 flex-shrink-0" />
                  <span>{trx.patientName}</span>
                </div>
              {/if}
              {#if trx.doctorName}
                <div class="text-[10px] text-slate-400">R/ {trx.doctorName}</div>
              {/if}
            </td>

            <!-- Jenis Transaksi -->
            <td class="py-3.5 px-4 text-center">
              <div class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border border-slate-200 bg-white text-slate-700 shadow-2xs">
                {#if trx.paymentMethod === "CASH"}
                  <Banknote class="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tunai</span>
                {:else if trx.paymentMethod === "QRIS"}
                  <QrCode class="w-3.5 h-3.5 text-blue-600" />
                  <span>QRIS</span>
                {:else if trx.paymentMethod === "TRANSFER"}
                  <ArrowUpRight class="w-3.5 h-3.5 text-purple-600" />
                  <span>Transfer</span>
                {:else if trx.paymentMethod === "DEBIT"}
                  <CreditCard class="w-3.5 h-3.5 text-indigo-600" />
                  <span>Debit</span>
                {:else}
                  <Clock class="w-3.5 h-3.5 text-amber-600" />
                  <span>Tempo</span>
                {/if}
              </div>
            </td>

            <!-- Grand Total -->
            <td class="py-3.5 px-4 text-right font-mono font-bold {trx.status === 'VOID' ? 'text-red-700' : 'text-slate-900'}">
              {formatRupiah(trx.grandTotal)}
            </td>

            <!-- Status Bayar -->
            <td class="py-3.5 px-4 text-center">
              {#if trx.status === "VOID"}
                <Badge type="DANGER" label="DIBATALKAN (VOID)" />
              {:else if trx.paymentStatus === "PAID"}
                <Badge type="SUCCESS" label="LUNAS" />
              {:else if trx.paymentStatus === "PARTIAL"}
                <Badge type="WARNING" label="SEBAGIAN" />
              {:else}
                <Badge type="DANGER" label="BELUM LUNAS" />
              {/if}
            </td>

            <!-- Aksi -->
            <td class="py-3.5 px-4 text-center">
              <div class="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onclick={() => openDetail(trx)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue transition-colors cursor-pointer"
                  title="Lihat Rincian Faktur"
                >
                  <Eye class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onclick={() => handleReprintThermal(trx)}
                  disabled={trx.status === "VOID"}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title={trx.status === "VOID" ? "Struk dibatalkan" : "Cetak Ulang Struk Thermal ESC/POS"}
                >
                  <Printer class="w-4 h-4" />
                </button>
                {#if canRefund && trx.status !== "VOID"}
                  <button
                    type="button"
                    onclick={() => handleGoToReturn(trx)}
                    class="p-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700 transition-colors cursor-pointer"
                    title="Ajukan Retur / Refund Pembeli"
                  >
                    <RotateCcw class="w-4 h-4" />
                  </button>
                {/if}
                {#if canVoidSale && trx.status !== "VOID"}
                  <button
                    type="button"
                    onclick={() => openVoidModal(trx)}
                    class="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 transition-colors cursor-pointer"
                    title="Batalkan Nota (Void Transaksi)"
                  >
                    <Ban class="w-4 h-4" />
                  </button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      {/snippet}

      {#snippet footerSummary()}
        <tr>
          <td colspan="4" class="py-3 px-4 text-slate-600 uppercase text-[11px] tracking-wider text-right font-semibold">
            {activeTab === "VOID" ? "Total Nilai Nota Dibatalkan (VOID):" : "Total Omzet Terfilter:"}
          </td>
          <td class="py-3 px-4 text-right font-black {activeTab === 'VOID' ? 'text-red-600' : 'text-brand-blue'} font-mono text-sm">
            {formatRupiah(totalFilteredNominal)}
          </td>
          <td colspan="2"></td>
        </tr>
      {/snippet}
    </DataTable>
  {/if}
</div>

<!-- MODAL RINCIAN TRANSAKSI PENJUALAN (GLASSMORPHIC) -->
{#if isDetailModalOpen && selectedTransaction}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isDetailModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <!-- Modal Header -->
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <FileText class="w-5 h-5 text-brand-blue" />
          <div>
            <div class="flex items-center gap-2">
              <span>Rincian Nota Penjualan</span>
              {#if selectedTransaction.branchName}
                <span class="px-2 py-0.5 rounded-full text-[10px] bg-blue-50 text-brand-blue border border-blue-200 font-semibold">
                  {selectedTransaction.branchName}
                </span>
              {/if}
            </div>
            <div class="font-mono text-xs text-brand-blue-700">{selectedTransaction.invoiceNo}</div>
          </div>
        </div>
        <button
          onclick={() => (isDetailModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if selectedTransaction.status === "VOID"}
        <div class="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-start gap-2">
          <Ban class="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <div class="leading-relaxed">
            <div class="font-bold text-red-800">TRANSAKSI INI TELAH DIBATALKAN (VOID)</div>
            <div class="text-[11px] text-red-700 mt-0.5">
              Alasan: <strong>{selectedTransaction.voidReason || "Pembatalan transaksi kasir"}</strong><br />
              {#if selectedTransaction.voidedByName}
                Dibatalkan oleh: <strong>{selectedTransaction.voidedByName}</strong><br />
              {/if}
              Waktu Pembatalan: {selectedTransaction.voidedAt ? new Date(selectedTransaction.voidedAt).toLocaleString("id-ID") : "-"}
            </div>
          </div>
        </div>
      {/if}

      <!-- Detail Info Bar -->
      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs">
        <div>
          <span class="text-slate-400 block text-[10px]">Cabang</span>
          <span class="font-semibold text-slate-800 truncate block" title={selectedTransaction.branchName}>{selectedTransaction.branchName || "Pusat"}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Waktu Transaksi</span>
          <span class="font-semibold text-slate-800">{selectedTransaction.createdAt}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Kasir Pelayan</span>
          <span class="font-semibold text-slate-800">{selectedTransaction.cashierName}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Pelanggan</span>
          <span class="font-semibold text-slate-800">{selectedTransaction.customerName}</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[10px]">Metode / Status</span>
          <span class="font-bold text-brand-blue">{selectedTransaction.paymentMethod} ({selectedTransaction.paymentStatus})</span>
        </div>
      </div>

      <!-- Resep Detail jika ada -->
      {#if selectedTransaction.patientName || selectedTransaction.doctorName}
        <div class="bg-blue-50/60 p-3 rounded-xl border border-blue-100 text-xs flex items-center justify-between">
          <div class="space-y-0.5">
            <div class="font-bold text-brand-navy-900 flex items-center gap-1.5">
              <Stethoscope class="w-4 h-4 text-brand-blue" />
              <span>Resep: {selectedTransaction.prescriptionNo || "Resep Dokter Langsung"}</span>
            </div>
            <div class="text-slate-600">Pasien: <strong>{selectedTransaction.patientName}</strong> &bull; Dokter: {selectedTransaction.doctorName}</div>
          </div>
          <span class="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white text-brand-blue border border-blue-200">
            Dispensing Terverifikasi
          </span>
        </div>
      {/if}

      <!-- Item Table -->
      <div class="overflow-x-auto rounded-xl border border-slate-100">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
              <th class="py-2.5 px-3">Nama Produk / Obat</th>
              <th class="py-2.5 px-3">Batch & ED</th>
              <th class="py-2.5 px-3 text-center">Qty</th>
              <th class="py-2.5 px-3 text-right">Harga</th>
              <th class="py-2.5 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
            {#if !selectedTransaction.items || selectedTransaction.items.length === 0}
              <tr>
                <td colspan="5" class="py-6 text-center text-slate-400 italic">
                  Tidak ada rincian item obat yang tercatat pada nota transaksi ini.
                </td>
              </tr>
            {:else}
              {#each selectedTransaction.items as item}
                <tr class={item.isVoided || Number(item.qty || 0) === 0 ? "bg-rose-50/50 text-slate-400" : ""}>
                  <td class="py-2.5 px-3">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class={item.isVoided || Number(item.qty || 0) === 0 ? "line-through font-semibold text-slate-500" : "font-semibold text-slate-900"}>{item.productName}</span>
                      {#if item.isVoided || Number(item.qty || 0) === 0}
                        <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-100 text-rose-700 border border-rose-300">
                          DINOLKAN (AUDIT)
                        </span>
                      {/if}
                    </div>
                    {#if item.voidReason}
                      <div class="text-[10px] text-rose-600 font-medium mt-0.5">
                        Alasan: {item.voidReason}
                      </div>
                    {/if}
                  </td>
                  <td class="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                    {item.batchNo} ({item.expDate})
                  </td>
                  <td class="py-2.5 px-3 text-center font-bold">
                    {#if item.isVoided || Number(item.qty || 0) === 0}
                      <span class="text-rose-600 font-mono">0 <span class="text-[10px] text-slate-400 font-normal">({item.originalQty || 1})</span></span> {item.unit}
                    {:else}
                      {item.qty} {item.unit}
                    {/if}
                  </td>
                  <td class="py-2.5 px-3 text-right font-mono">{formatRupiah(item.price)}</td>
                  <td class="py-2.5 px-3 text-right font-mono font-bold {item.isVoided || Number(item.qty || 0) === 0 ? 'text-slate-400 line-through' : 'text-slate-900'}">{formatRupiah(item.subtotal)}</td>
                </tr>
              {/each}
            {/if}
          </tbody>
        </table>
      </div>

      <!-- Financial Calculation Summary -->
      <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1.5 text-xs">
        <div class="flex justify-between text-slate-600">
          <span>Subtotal Barang:</span>
          <span class="font-mono font-bold">{formatRupiah(selectedTransaction.subtotal)}</span>
        </div>
        {#if selectedTransaction.discountAmount > 0}
          <div class="flex justify-between text-emerald-600 font-semibold">
            <span>Diskon Faktur:</span>
            <span class="font-mono">- {formatRupiah(selectedTransaction.discountAmount)}</span>
          </div>
        {/if}
        {#if selectedTransaction.tuslahAmount > 0}
          <div class="flex justify-between text-slate-600">
            <span>Jasa Farmasi / Tuslah Racikan:</span>
            <span class="font-mono font-bold">+{formatRupiah(selectedTransaction.tuslahAmount)}</span>
          </div>
        {/if}
        {#if selectedTransaction.embalaseAmount > 0}
          <div class="flex justify-between text-slate-600">
            <span>Wadah / Embalase / Ongkir:</span>
            <span class="font-mono font-bold">+{formatRupiah(selectedTransaction.embalaseAmount)}</span>
          </div>
        {/if}
        <div class="flex justify-between text-sm font-black text-slate-900 pt-2 border-t border-slate-200">
          <span>GRAND TOTAL:</span>
          <span class="text-brand-blue-700 font-mono text-base">{formatRupiah(selectedTransaction.grandTotal)}</span>
        </div>
        <div class="flex justify-between text-slate-500 text-[11px] pt-1">
          <span>Uang Diterima: {formatRupiah(selectedTransaction.paidAmount)}</span>
          <span>Kembalian: {formatRupiah(selectedTransaction.changeAmount)}</span>
        </div>
      </div>

      <!-- Footer Buttons -->
      <div class="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onclick={() => handleReprintThermal(selectedTransaction)}
          disabled={selectedTransaction.status === "VOID"}
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Printer class="w-4 h-4 text-emerald-600" />
          <span>{selectedTransaction.status === "VOID" ? "Struk Telah Dibatalkan" : "Cetak Ulang Struk Kasir"}</span>
        </button>

        <div class="flex items-center gap-2">
          {#if canRefund && selectedTransaction.status !== "VOID"}
            <button
              type="button"
              onclick={() => {
                isDetailModalOpen = false;
                handleGoToReturn(selectedTransaction);
              }}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition-colors"
            >
              <RotateCcw class="w-4 h-4 text-amber-600" />
              <span>Refund / Retur</span>
            </button>
          {/if}

          {#if canVoidSale && selectedTransaction.status !== "VOID"}
            <button
              type="button"
              onclick={() => {
                isDetailModalOpen = false;
                openVoidModal(selectedTransaction);
              }}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-colors"
            >
              <Ban class="w-4 h-4 text-red-600" />
              <span>Batalkan Nota (Void)</span>
            </button>
          {/if}

          <button
            type="button"
            onclick={() => (isDetailModalOpen = false)}
            class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: VOID TRANSAKSI PENJUALAN KASIR -->
{#if isVoidModalOpen && transactionToVoid}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget && !isSubmittingVoid) isVoidModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-red-200 overflow-hidden animate-in fade-in zoom-in duration-150">
      <div class="p-4 bg-red-50 border-b border-red-100 flex items-center justify-between">
        <div class="flex items-center gap-2 text-red-900 font-bold text-sm">
          <Ban class="w-5 h-5 text-red-600" />
          <span>Batalkan Transaksi (Void Nota)</span>
        </div>
        <button
          onclick={() => (isVoidModalOpen = false)}
          disabled={isSubmittingVoid}
          class="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 leading-relaxed">
          <strong>Perhatian:</strong> Tindakan ini akan membatalkan nota <strong>{transactionToVoid.invoiceNo || transactionToVoid.invoiceNumber}</strong> ({formatRupiah(transactionToVoid.grandTotal)}). Seluruh stok obat pada nota ini akan otomatis <strong>dikembalikan ke batch rak apotek</strong>.
        </div>

        <div>
          <label for="void-reason" class="block font-bold text-slate-700 mb-1">
            Alasan Pembatalan Nota <span class="text-red-500">*</span>
          </label>
          <textarea
            id="void-reason"
            bind:value={voidReason}
            rows={3}
            placeholder="Contoh: Pelanggan salah pilih obat, salah input jumlah, salah metode bayar..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:bg-white focus:ring-2 focus:ring-red-500/20 focus:border-red-500 resize-none"
          ></textarea>
        </div>
      </div>

      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (isVoidModalOpen = false)}
          disabled={isSubmittingVoid}
          class="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleConfirmVoid}
          disabled={isSubmittingVoid || !voidReason.trim()}
          class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
        >
          {#if isSubmittingVoid}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Memproses Void...</span>
          {:else}
            <Ban class="w-4 h-4" />
            <span>Ya, Batalkan Nota</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL PREVIEW ANTREAN KERANJANG DIPARKIR (F6/F7 HOLD) -->
{#if isHeldModalOpen && selectedHeldCart}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isHeldModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-amber-200 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-amber-900 font-bold">
          <PauseCircle class="w-5 h-5 text-amber-600" />
          <div>
            <div class="text-sm font-bold text-slate-900">Antrean Keranjang Diparkir (F6)</div>
            <div class="font-mono text-xs text-amber-800">{selectedHeldCart.refNo} &bull; Jam {selectedHeldCart.heldAt}</div>
          </div>
        </div>
        <button
          onclick={() => (isHeldModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-amber-50/70 p-3 rounded-xl border border-amber-200/60 text-xs space-y-1">
        <div class="flex justify-between">
          <span class="text-amber-800">Pelanggan / Pasien:</span>
          <span class="font-bold text-amber-950">{selectedHeldCart.customerName} ({selectedHeldCart.patientName})</span>
        </div>
        <div class="flex justify-between">
          <span class="text-amber-800">Mode Transaksi:</span>
          <span class="font-bold uppercase text-amber-950">{selectedHeldCart.customerType}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-amber-800">Penyimpanan:</span>
          <span class="font-semibold text-amber-950">{selectedHeldCart.source === 'POS_LOCAL' ? 'Kasir POS Offline (localStorage)' : 'Database Server'}</span>
        </div>
      </div>

      <div class="overflow-x-auto rounded-xl border border-slate-100 max-h-60 overflow-y-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 text-slate-500 font-bold border-b border-slate-100 sticky top-0">
              <th class="py-2 px-3">Obat</th>
              <th class="py-2 px-3 text-center">Qty</th>
              <th class="py-2 px-3 text-right">Harga</th>
              <th class="py-2 px-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
            {#each selectedHeldCart.items as item}
              <tr>
                <td class="py-2 px-3 font-semibold text-slate-900">{item.name || item.productName}</td>
                <td class="py-2 px-3 text-center font-bold">{item.quantity || item.qty} {item.selectedUnit || item.unit || "PCS"}</td>
                <td class="py-2 px-3 text-right font-mono">{formatRupiah(item.unitPrice || item.price || 0)}</td>
                <td class="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatRupiah(item.subtotal || 0)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="flex justify-between items-center text-sm font-black text-slate-900 pt-2 border-t border-slate-200">
        <span>ESTIMASI TOTAL:</span>
        <span class="text-amber-700 font-mono text-base">{formatRupiah(selectedHeldCart.total)}</span>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-between">
        <button
          type="button"
          onclick={() => (isHeldModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
        >
          Tutup
        </button>
        <a
          href="/pos?recallId={encodeURIComponent(selectedHeldCart.id)}"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm"
        >
          <span>Panggil di Kasir POS (F7)</span>
          <ArrowUpRight class="w-4 h-4" />
        </a>
      </div>
    </div>
  </div>
{/if}

<ThermalReceiptSheet receipt={activeReprintReceipt} />
