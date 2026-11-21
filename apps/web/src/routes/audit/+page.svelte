<script lang="ts">
  import { onMount } from "svelte";
  import {
    ShieldAlert,
    DollarSign,
    Package,
    AlertTriangle,
    CheckCircle2,
    TrendingDown,
    TrendingUp,
    Eye,
    RotateCcw,
    Search,
    User,
    Store,
    Clock,
    ArrowUpRight,
    Ban,
    Calculator,
    HelpCircle,
    Receipt,
    FileText,
    Filter,
    AlertCircle,
    ArrowLeftRight,
    ArrowRight,
    X,
    ExternalLink
  } from "lucide-svelte";
  import { goto } from "$app/navigation";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { formatRupiah } from "@apoteku/core";

  // Interfaces
  interface ShiftAuditRow {
    id: string;
    shiftNumber: number;
    shiftName: string;
    date: string;
    startTimeFormatted: string;
    endTimeFormatted: string;
    cashierName: string;
    cashierUsername?: string;
    cashierRole?: string;
    branchId: string;
    branchCode?: string;
    branchName: string;
    initialCash: number;
    cashSales: number;
    nonCashSales: number;
    cashIn: number;
    cashOut: number;
    expectedCash: number;
    actualCash: number;
    cashDifference: number; // actual - expected
    status: "SEIMBANG" | "TEKOR" | "SURPLUS" | "SEDANG_BUKA";
    notes?: string;
    isOpen: boolean;
  }

  interface StockOpnameAuditRow {
    id: string;
    date: string;
    productId: string;
    productName: string;
    sku: string;
    unit: string;
    batchNo: string;
    branchId: string;
    branchCode?: string;
    branchName: string;
    initialStock: number;
    stockIn: number;
    stockOut: number;
    systemQty: number;
    actualQty: number;
    differenceQty: number; // actual - system
    costPerUnit: number;
    lostAmount: number;
    status: "SESUAI" | "DEFISIT" | "SURPLUS";
    notes?: string;
    inspectorName: string;
  }

  interface AuditTrailStep {
    stepNo: number;
    title: string;
    description: string;
    status: "DEFICIT" | "INFO" | "WARNING" | "CLEAN";
  }

  interface FraudCorrelationRow {
    id: string;
    date: string;
    branchId: string;
    branchCode?: string;
    branchName: string;
    personInCharge?: string;
    cashierName: string;
    shiftName: string;
    productId: string;
    productName: string;
    docNumber?: string;
    stockDifferenceQty: number;
    stockLostValue: number;
    cashDifferenceAmount: number;
    voidCount: number;
    voidLostValue: number;
    findingCategory?: "DEFISIT_OPNAME" | "KORELASI_KASIR_OPNAME" | "SELISIH_KAS";
    categoryLabel?: string;
    severityLevel?: "TINGGI" | "SEDANG" | "RENDAH";
    suspectedModus: string;
    riskLevel: "TINGGI" | "SEDANG" | "RENDAH";
    recommendation: string;
    evidenceNotes: string;
    auditExplanation?: string;
    trailSteps?: AuditTrailStep[];
    actionSteps?: string[];
    invoiceRef?: string;
    referenceDoc?: string;
  }

  interface VoidAuditRow {
    id: string;
    transactionId: string;
    invoiceNo: string;
    createdAt: string;
    cashierName: string;
    branchId?: string;
    branchCode?: string;
    branchName: string;
    customerName: string;
    productName: string;
    batchNo: string;
    unit: string;
    originalQty: number;
    price: number;
    lostSubtotal: number;
    voidType: "NOLKAN_ITEM" | "TRANSAKSI_VOID";
    voidReason: string;
  }

  // Reactive State
  let isLoading = $state(false);
  let branches = $state<any[]>([]);
  let selectedBranchId = $state(
    authStore.isAllBranches || !authStore.user?.branchId || authStore.user?.branchId === "ALL" || authStore.user?.branchId === "1"
      ? "ALL"
      : authStore.user.branchId
  );

  let activeTab = $state<"CASH" | "STOCK" | "FRAUD" | "VOID">("FRAUD");
  let searchQuery = $state("");
  let stockFilterStatus = $state<"ALL" | "DIFF" | "DEFICIT" | "SURPLUS" | "MATCHED">("ALL");
  let currentPage = $state(1);
  let pageSize = $state(10);

  // Raw Data State
  let shiftAudits = $state<ShiftAuditRow[]>([]);
  let stockAudits = $state<StockOpnameAuditRow[]>([]);
  let fraudCases = $state<FraudCorrelationRow[]>([]);
  let voidItems = $state<VoidAuditRow[]>([]);

  // Modal State
  let selectedFraudCase = $state<FraudCorrelationRow | null>(null);
  let isFraudModalOpen = $state(false);
  let selectedShiftAudit = $state<ShiftAuditRow | null>(null);
  let isShiftModalOpen = $state(false);

  // Helper pemeriksa item void yang valid
  function isItemTrulyVoided(it: any): boolean {
    if (!it) return false;
    if (it.isVoided === true) return true;
    if (it.voidReason && typeof it.voidReason === "string" && it.voidReason.trim() !== "") return true;
    const origQty = Number(it.originalQty || 0);
    const hasCurrentQty = it.quantity !== undefined || it.qty !== undefined;
    const currentQty = it.quantity !== undefined ? Number(it.quantity) : Number(it.qty || 0);
    if (origQty > 0 && hasCurrentQty && currentQty === 0) return true;
    return false;
  }

  // Helper pencari kode cabang yang akurat
  function resolveBranchCode(branchId?: string, fallbackName?: string, explicitCode?: string): string {
    if (explicitCode && explicitCode !== "-" && explicitCode.trim()) return explicitCode.trim();
    if (branchId) {
      const found = branches.find((b) => b.id === branchId);
      if (found?.code) return found.code;
    }
    if (fallbackName) {
      const m = fallbackName.match(/FARMA\s*(\d+)/i);
      if (m) return `HF${m[1]}`;
    }
    return "-";
  }

  // Load Semua Alur Data Audit
  async function loadAllAuditData(branchId?: string) {
    isLoading = true;
    const targetBranch = branchId ?? selectedBranchId ?? (authStore.isAllBranches ? "ALL" : authStore.user?.branchId);

    try {
      // 1. Ambil data transaksi penjualan & shift
      const [salesRes, shiftsRes, opnameRes, cashflowRes] = await Promise.all([
        api.erp.getSales(200, targetBranch).catch(() => null),
        api.shift.list({ branchId: targetBranch, limit: 50 }).catch(() => null),
        api.inventory.getOpnameHistory({ branchId: targetBranch, limit: 100 }).catch(() => null),
        api.finance.getCashflow(targetBranch !== "ALL" ? targetBranch : undefined).catch(() => null)
      ]);

      // Ambil transaksi offline Dexie
      let localPendingSales: any[] = [];
      if (typeof window !== "undefined") {
        try {
          const { localDb } = await import("@apoteku/db/client-indexeddb");
          localPendingSales = await localDb.pendingSales.toArray();
        } catch (_) {}
      }

      // ----------------------------------------------------
      // A. OLAH DATA 1: Log Pembatalan (Nolkan Item & VOID)
      // ----------------------------------------------------
      const compiledVoidList: VoidAuditRow[] = [];
      const seenVoidKeys = new Set<string>();

      // Dari Postgres Sales
      const salesData = salesRes?.success && Array.isArray(salesRes.data) ? salesRes.data : [];
      for (const s of salesData) {
        if (targetBranch !== "ALL" && s.branchId && s.branchId !== targetBranch) continue;

        // Transaksi berstatus VOID
        if (s.status === "VOID") {
          const vKey = `void-sale-${s.id}`;
          if (!seenVoidKeys.has(vKey)) {
            seenVoidKeys.add(vKey);
            compiledVoidList.push({
              id: vKey,
              transactionId: s.id,
              invoiceNo: s.invoiceNo || s.invoiceNumber || "-",
              createdAt: s.createdAt || "-",
              cashierName: s.cashierName || "Kasir Utama",
              branchId: s.branchId,
              branchCode: resolveBranchCode(s.branchId, s.branchName, s.branchCode),
              branchName: s.branchName || "Pusat",
              customerName: s.customerName || "Pelanggan Umum",
              productName: `Seluruh Nota (${(s.items || []).length} Item)`,
              batchNo: "-",
              unit: "NOTA",
              originalQty: 1,
              price: Number(s.grandTotal || 0),
              lostSubtotal: Number(s.grandTotal || 0),
              voidType: "TRANSAKSI_VOID",
              voidReason: s.voidReason || "Pembatalan nota penuh"
            });
          }
        }

        // Baris item yang dinolkan di keranjang belanja
        if (Array.isArray(s.items)) {
          for (const it of s.items) {
            if (isItemTrulyVoided(it)) {
              const itemKey = `void-item-${it.id || `${s.id}-${it.productId}`}`;
              if (!seenVoidKeys.has(itemKey)) {
                seenVoidKeys.add(itemKey);
                const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
                const price = Number(it.price || it.unitPrice || 0);
                compiledVoidList.push({
                  id: itemKey,
                  transactionId: s.id,
                  invoiceNo: s.invoiceNo || s.invoiceNumber || "-",
                  createdAt: s.createdAt || "-",
                  cashierName: s.cashierName || "Kasir Utama",
                  branchId: s.branchId,
                  branchCode: resolveBranchCode(s.branchId, s.branchName, s.branchCode),
                  branchName: s.branchName || "Pusat",
                  customerName: s.customerName || "Pelanggan Umum",
                  productName: it.productName || it.name || "Obat",
                  batchNo: it.batchNo || "-",
                  unit: it.unit || it.unitName || "PCS",
                  originalQty: origQty,
                  price,
                  lostSubtotal: origQty * price,
                  voidType: "NOLKAN_ITEM",
                  voidReason: it.voidReason || "Ditolkan di keranjang kasir"
                });
              }
            }
          }
        }
      }

      // Dari Dexie localPendingSales
      for (const ps of localPendingSales) {
        const p = ps.payload || ps;
        if (targetBranch !== "ALL" && p.branchId && p.branchId !== targetBranch) continue;
        if (Array.isArray(p.items)) {
          for (const it of p.items) {
            if (isItemTrulyVoided(it)) {
              const itemKey = `void-local-${ps.id || p.invoiceNumber}-${it.productId || it.name}`;
              if (!seenVoidKeys.has(itemKey)) {
                seenVoidKeys.add(itemKey);
                const origQty = Number(it.originalQty) > 0 ? Number(it.originalQty) : 1;
                const price = Number(it.unitPrice || it.price || 0);
                compiledVoidList.push({
                  id: itemKey,
                  transactionId: ps.id || "LOKAL",
                  invoiceNo: ps.invoiceNo || p.invoiceNumber || "INV-LOKAL",
                  createdAt: ps.createdAt ? new Date(ps.createdAt).toLocaleString("id-ID") : "Baru saja",
                  cashierName: p.cashierName || "Kasir Utama",
                  branchId: p.branchId,
                  branchCode: resolveBranchCode(p.branchId, p.branchName, p.branchCode),
                  branchName: p.branchName || "Kasir POS Lokal",
                  customerName: p.customerName || p.patientName || "Pelanggan Umum",
                  productName: it.name || it.productName || "Obat",
                  batchNo: (it.batches && it.batches[0]?.batchNo) || "-",
                  unit: it.selectedUnit || it.unit || "PCS",
                  originalQty: origQty,
                  price,
                  lostSubtotal: origQty * price,
                  voidType: "NOLKAN_ITEM",
                  voidReason: it.voidReason || "Ditolkan di keranjang kasir"
                });
              }
            }
          }
        }
      }
      voidItems = compiledVoidList;

      // ----------------------------------------------------
      // B. OLAH DATA 2: Rekonsiliasi Kas & Uang Laci (Shift)
      // ----------------------------------------------------
      const compiledShiftList: ShiftAuditRow[] = [];
      const rawShifts = Array.isArray(shiftsRes?.data) ? shiftsRes.data : Array.isArray(shiftsRes) ? shiftsRes : [];

      if (rawShifts.length > 0) {
        for (const sh of rawShifts) {
          const init = Number(sh.initialCash || 0);
          const act = Number(sh.actualCash || 0);
          const exp = Number(sh.expectedCash || init);
          const diff = Number(sh.cashDifference !== undefined ? sh.cashDifference : act - exp);
          const isClosed = !sh.isOpen;

          let st: ShiftAuditRow["status"] = "SEIMBANG";
          if (!isClosed) st = "SEDANG_BUKA";
          else if (diff < -500) st = "TEKOR";
          else if (diff > 500) st = "SURPLUS";

          const startFormatted = sh.startTime
            ? new Date(sh.startTime).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
            : "-";
          const endFormatted = sh.isOpen
            ? "Sedang Berjalan (Shift Aktif)"
            : sh.endTime
              ? new Date(sh.endTime).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
              : "-";

          compiledShiftList.push({
            id: sh.id,
            shiftNumber: sh.shiftNumber || 1,
            shiftName: sh.shiftLabel || `Shift ${sh.shiftNumber || 1}`,
            date: startFormatted,
            startTimeFormatted: startFormatted,
            endTimeFormatted: endFormatted,
            cashierName: sh.cashierName || sh.userName || sh.performedByName || "Kasir Utama",
            cashierUsername: sh.cashierUsername || sh.userUsername || undefined,
            cashierRole: sh.cashierRole || sh.userRole || undefined,
            branchId: sh.branchId,
            branchCode: resolveBranchCode(sh.branchId, sh.branchName, sh.branchCode),
            branchName: sh.branchName || "Apotek Hafidz Farma",
            initialCash: init,
            cashSales: Number(sh.totalSales || 0) - Number(sh.totalNonCash || 0),
            nonCashSales: Number(sh.totalNonCash || 0),
            cashIn: Number(sh.pettyCashIn || 0),
            cashOut: Number(sh.pettyCashOut || 0),
            expectedCash: exp,
            actualCash: act,
            cashDifference: diff,
            status: st,
            notes: sh.notes || undefined,
            isOpen: !isClosed
          });
        }
      }
      shiftAudits = compiledShiftList;

      // ----------------------------------------------------
      // C. OLAH DATA 3: Rekonsiliasi Stok Obat (Stock Opname)
      // ----------------------------------------------------
      const compiledStockList: StockOpnameAuditRow[] = [];
      const rawOpnames = opnameRes?.success && Array.isArray(opnameRes.data) ? opnameRes.data : [];

      if (rawOpnames.length > 0) {
        for (const adj of rawOpnames) {
          const adjDate = adj.adjustmentDate || adj.date ? new Date(adj.adjustmentDate || adj.date).toLocaleDateString("id-ID") : "-";
          for (const item of (adj.items || [])) {
            const sys = Number(item.systemQty || 0);
            const act = Number(item.actualQty || 0);
            const diff = Number(item.differenceQty !== undefined ? item.differenceQty : act - sys);
            const cost = Number(item.costPerUnit || 0);
            let st: StockOpnameAuditRow["status"] = "SESUAI";
            if (diff < 0) st = "DEFISIT";
            else if (diff > 0) st = "SURPLUS";

            compiledStockList.push({
              id: item.id,
              date: adjDate,
              productId: item.productId,
              productName: item.productName || "Obat",
              sku: item.sku || "-",
              unit: item.unit || "TAB",
              batchNo: item.batchNumber || "-",
              branchId: adj.branchId,
              branchCode: resolveBranchCode(adj.branchId, adj.branchName, adj.branchCode),
              branchName: adj.branchName || "Pusat",
              initialStock: sys,
              stockIn: 0,
              stockOut: 0,
              systemQty: sys,
              actualQty: act,
              differenceQty: diff,
              costPerUnit: cost,
              lostAmount: Math.abs(diff) * cost,
              status: st,
              notes: item.notes || adj.reason || undefined,
              inspectorName: adj.performedByName || adj.operator || "Petugas Apotek"
            });
          }
        }
      }
      stockAudits = compiledStockList;

      // ----------------------------------------------------
      // D. OLAH DATA 4: Analisis & Alur Temuan Audit (Audit Trail)
      // ----------------------------------------------------
      const compiledAuditFindings: FraudCorrelationRow[] = [];

      // 1. Temuan Defisit Stok Fisik pada Stock Opname
      for (const so of stockAudits) {
        if (so.differenceQty < 0 && !compiledAuditFindings.some((f) => f.productId === so.productId)) {
          // Cari apakah ada korelasi dengan item kasir yang dinolkan atau nota VOID
          const relatedVoid = voidItems.find(
            (vi) => vi.productName.toLowerCase().includes(so.productName.toLowerCase()) || so.productName.toLowerCase().includes(vi.productName.toLowerCase())
          );

          const absDiff = Math.abs(so.differenceQty);
          const hasVoidCorrelation = !!relatedVoid;
          const category = hasVoidCorrelation ? ("KORELASI_KASIR_OPNAME" as const) : ("DEFISIT_OPNAME" as const);
          const catLabel = hasVoidCorrelation ? "Korelasi Kasir & Fisik Minus" : "Selisih Defisit Opname";
          const severity = (so.lostAmount >= 100000 || absDiff >= 10 || hasVoidCorrelation ? "TINGGI" : "SEDANG") as "TINGGI" | "SEDANG" | "RENDAH";

          const steps: AuditTrailStep[] = [
            {
              stepNo: 1,
              title: "Pemeriksaan Fisik Lapangan (Stock Opname)",
              description: `Hasil opname tanggal ${so.date} oleh ${so.inspectorName} mendapati fisik riil hanya ada ${so.actualQty} ${so.unit}, sedangkan saldo komputer adalah ${so.systemQty} ${so.unit} (terdapat kekurangan fisik ${absDiff} ${so.unit}).`,
              status: "DEFICIT"
            },
            {
              stepNo: 2,
              title: "Pengecekan Alur Transaksi Kasir (POS)",
              description: hasVoidCorrelation
                ? `Ditemukan riwayat di kasir: Item ini pernah dinolkan sebanyak ${relatedVoid.originalQty} ${relatedVoid.unit} pada faktur ${relatedVoid.invoiceNo} oleh ${relatedVoid.cashierName} (Alasan: "${relatedVoid.voidReason}").`
                : `Tidak ditemukan riwayat pembatalan atau item dinolkan di kasir untuk produk ini pada periode pemeriksaan. Selisih terjadi di area penyimpanan fisik/gudang.`,
              status: hasVoidCorrelation ? "WARNING" : "INFO"
            },
            {
              stepNo: 3,
              title: "Dampak Finansial (Beban Nilai HPP)",
              description: `Estimasi kerugian HPP akibat barang belum tercatat keluar adalah ${formatRupiah(so.lostAmount)} (berdasarkan HPP satuan @${formatRupiah(so.costPerUnit)}).`,
              status: "INFO"
            }
          ];

          const explanation = hasVoidCorrelation
            ? `Terdapat selisih fisik minus ${absDiff} ${so.unit} saat opname yang bertepatan dengan adanya pencatatan ${relatedVoid.originalQty} unit yang dinolkan di kasir pada nota ${relatedVoid.invoiceNo}. Perlu verifikasi apakah obat fisik diserahkan atau masih di rak.`
            : `Stok fisik di rak tercatat kurang ${absDiff} ${so.unit} dari catatan saldo sistem. Belum ditemukan dokumen mutasi keluar (resep, penjualan, atau faktur rusak) yang mencatat pengurangan ini.`;

          const actions = hasVoidCorrelation
            ? [
                `Kroscek nota kasir ${relatedVoid.invoiceNo} kepada kasir bertugas (${relatedVoid.cashierName}) mengenai alasan pembatalan item.`,
                `Verifikasi apakah fisik ${relatedVoid.originalQty} ${relatedVoid.unit} sempat dikembalikan ke rak atau diserahkan ke pembeli.`,
                `Lakukan audit kartu stok (stock ledger) pada rentang tanggal transaksi tersebut.`
              ]
            : [
                `Buka Kartu Stok (Stock Ledger) untuk menelusuri transaksi keluar-masuk terakhir obat ini.`,
                `Periksa lemari karantina apakah terdapat kemasan rusak/pecah/expired yang belum diinput ke menu retur/pemusnahan.`,
                `Lakukan re-count (hitung ulang fisik) bersama Apoteker Penanggung Jawab untuk memastikan akurasi rak.`
              ];

          compiledAuditFindings.push({
            id: `finding-stock-${so.id}`,
            date: so.date,
            branchId: so.branchId,
            branchCode: so.branchCode || resolveBranchCode(so.branchId, so.branchName),
            branchName: so.branchName,
            personInCharge: so.inspectorName || "Petugas Apotek",
            cashierName: so.inspectorName || "Petugas Apotek",
            shiftName: "Stock Opname Fisik",
            productId: so.productId,
            productName: so.productName,
            docNumber: so.batchNo !== "-" ? `Batch: ${so.batchNo}` : undefined,
            stockDifferenceQty: so.differenceQty,
            stockLostValue: so.lostAmount,
            cashDifferenceAmount: 0,
            voidCount: relatedVoid ? relatedVoid.originalQty : 0,
            voidLostValue: relatedVoid ? relatedVoid.lostSubtotal : 0,
            findingCategory: category,
            categoryLabel: catLabel,
            severityLevel: severity,
            suspectedModus: catLabel,
            riskLevel: severity,
            recommendation: actions[0],
            evidenceNotes: explanation,
            auditExplanation: explanation,
            trailSteps: steps,
            actionSteps: actions,
            referenceDoc: relatedVoid?.invoiceNo || (so.batchNo !== "-" ? `Batch: ${so.batchNo}` : undefined),
            invoiceRef: relatedVoid?.invoiceNo || undefined
          });
        }
      }

      // 2. Temuan Kasir Tekor: Selisih Kas Minus pada Shift Kasir
      for (const sh of shiftAudits) {
        if (sh.status === "TEKOR") {
          const absCashDiff = Math.abs(sh.cashDifference);
          const steps: AuditTrailStep[] = [
            {
              stepNo: 1,
              title: "Penghitungan Kas Fisik Tutup Shift",
              description: `Uang tunai fisik yang diserahkan kasir saat tutup shift tercatat ${formatRupiah(sh.actualCash)}, sedangkan nilai kas yang seharusnya ada menurut sistem adalah ${formatRupiah(sh.expectedCash)}.`,
              status: "DEFICIT"
            },
            {
              stepNo: 2,
              title: "Rincian Alur Mutasi Kasir",
              description: `Modal awal laci ${formatRupiah(sh.initialCash)} + Penjualan tunai ${formatRupiah(sh.cashSales)} - Pengeluaran kas kecil laci ${formatRupiah(sh.cashOut)}. Hasil bersih menghasilkan selisih minus ${formatRupiah(absCashDiff)}.`,
              status: "WARNING"
            },
            {
              stepNo: 3,
              title: "Status Keterangan Kasir",
              description: sh.notes ? `Catatan saat penutupan shift: "${sh.notes}".` : "Tidak ada catatan keterangan selisih yang diisi kasir saat tutup shift.",
              status: "INFO"
            }
          ];

          const explanation = `Uang tunai fisik di laci kasir lebih sedikit ${formatRupiah(absCashDiff)} dibandingkan akumulasi modal dan penjualan tunai yang tercatat pada sistem.`;
          const actions = [
            `Minta Berita Acara Rekonsiliasi Tutup Shift dari kasir bertugas (${sh.cashierName}).`,
            `Periksa nota pengeluaran kas kecil (petty cash) laci kasir apakah ada bukti struk yang belum terinput.`,
            `Lakukan kroscek rincian transaksi tunai pada shift tersebut.`
          ];

          compiledAuditFindings.push({
            id: `finding-shift-${sh.id}`,
            date: sh.date,
            branchId: sh.branchId,
            branchCode: sh.branchCode || resolveBranchCode(sh.branchId, sh.branchName),
            branchName: sh.branchName,
            personInCharge: sh.cashierName,
            cashierName: sh.cashierName,
            shiftName: sh.shiftName,
            productId: "-",
            productName: "Kas Fisik Laci Kasir",
            docNumber: sh.shiftName,
            stockDifferenceQty: 0,
            stockLostValue: 0,
            cashDifferenceAmount: sh.cashDifference,
            voidCount: 0,
            voidLostValue: 0,
            findingCategory: "SELISIH_KAS",
            categoryLabel: "Selisih Kas Laci Minus",
            severityLevel: absCashDiff >= 50000 ? "TINGGI" : "SEDANG",
            suspectedModus: "Selisih Kas Laci Minus",
            riskLevel: absCashDiff >= 50000 ? "TINGGI" : "SEDANG",
            recommendation: actions[0],
            evidenceNotes: explanation,
            auditExplanation: explanation,
            trailSteps: steps,
            actionSteps: actions,
            referenceDoc: sh.shiftName,
            invoiceRef: undefined
          });
        }
      }

      fraudCases = compiledAuditFindings;

    } catch (err) {
      console.error("[AuditPage] Error load audit data:", err);
      alertStore.toast("Gagal memuat data audit lengkap.", "danger", "Error");
    } finally {
      isLoading = false;
    }
  }

  onMount(async () => {
    try {
      const branchRes = await api.erp.getBranches().catch(() => null);
      const bList = branchRes?.data || (Array.isArray(branchRes) ? branchRes : []);
      if (bList.length > 0) {
        branches = bList;
      }
    } catch (_) {}
    await loadAllAuditData(selectedBranchId);
  });

  // ----------------------------------------------------
  // METRIK RINGKASAN HASIL AKHIR (Top Cards)
  // ----------------------------------------------------
  let totalCashDiscrepancy = $derived(
    shiftAudits.reduce((acc, s) => acc + s.cashDifference, 0)
  );

  let totalDeficitUnits = $derived(
    stockAudits.filter((s) => s.differenceQty < 0).reduce((acc, s) => acc + Math.abs(s.differenceQty), 0)
  );

  let totalSurplusUnits = $derived(
    stockAudits.filter((s) => s.differenceQty > 0).reduce((acc, s) => acc + s.differenceQty, 0)
  );

  let totalDiscrepantItemsCount = $derived(
    stockAudits.filter((s) => s.differenceQty !== 0).length
  );

  let totalMatchedItemsCount = $derived(
    stockAudits.filter((s) => s.differenceQty === 0).length
  );

  let totalStockLossValue = $derived(
    stockAudits.filter((s) => s.differenceQty < 0).reduce((acc, s) => acc + s.lostAmount, 0)
  );

  let highRiskCasesCount = $derived(
    fraudCases.filter((c) => (c.severityLevel || c.riskLevel) === "TINGGI").length
  );

  let totalAuditAccuracyPercent = $derived.by(() => {
    const totalChecks = stockAudits.length + shiftAudits.length;
    if (totalChecks === 0) return 100;
    const cleanChecks = stockAudits.filter((s) => s.differenceQty === 0).length + shiftAudits.filter((s) => Math.abs(s.cashDifference) <= 500).length;
    return Math.round((cleanChecks / totalChecks) * 1000) / 10;
  });

  let auditIntegrityStatus = $derived.by(() => {
    const totalChecks = stockAudits.length + shiftAudits.length;
    if (totalChecks === 0) {
      return {
        label: "Belum Ada Audit",
        colorClass: "text-slate-500",
        borderClass: "border-slate-200",
        bgBadgeClass: "bg-slate-100 text-slate-700",
        desc: "Belum dilakukan opname fisik atau tutup shift pada cabang ini"
      };
    }
    const pct = totalAuditAccuracyPercent;
    if (pct >= 90) {
      return {
        label: "Sangat Baik (Klop)",
        colorClass: "text-emerald-700",
        borderClass: "border-emerald-200",
        bgBadgeClass: "bg-emerald-100 text-emerald-700",
        desc: "Sebagian besar fisik dan sistem seimbang sempurna"
      };
    }
    if (pct >= 70) {
      return {
        label: "Cukup Baik",
        colorClass: "text-blue-700",
        borderClass: "border-blue-200",
        bgBadgeClass: "bg-blue-100 text-blue-700",
        desc: "Mayoritas data transaksi dan fisik klop"
      };
    }
    if (pct >= 40) {
      return {
        label: "Perlu Perhatian",
        colorClass: "text-amber-700",
        borderClass: "border-amber-200",
        bgBadgeClass: "bg-amber-100 text-amber-700",
        desc: "Ditemukan beberapa selisih fisik"
      };
    }
    return {
      label: "Banyak Selisih (Kritis)",
      colorClass: "text-rose-700",
      borderClass: "border-rose-200",
      bgBadgeClass: "bg-rose-100 text-rose-700",
      desc: "Sebagian besar item yang diperiksa memiliki selisih fisik"
    };
  });

  // Filtered views
  let filteredShiftAudits = $derived(
    shiftAudits.filter((s) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        s.shiftName.toLowerCase().includes(q) ||
        s.cashierName.toLowerCase().includes(q) ||
        (s.branchCode && s.branchCode.toLowerCase().includes(q)) ||
        (s.branchName && s.branchName.toLowerCase().includes(q)) ||
        (s.notes && s.notes.toLowerCase().includes(q)) ||
        s.status.toLowerCase().includes(q)
      );
    })
  );

  let filteredStockAudits = $derived(
    stockAudits.filter((s) => {
      // Filter status tab
      if (stockFilterStatus === "DIFF" && s.differenceQty === 0) return false;
      if (stockFilterStatus === "DEFICIT" && s.differenceQty >= 0) return false;
      if (stockFilterStatus === "SURPLUS" && s.differenceQty <= 0) return false;
      if (stockFilterStatus === "MATCHED" && s.differenceQty !== 0) return false;

      // Filter search
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        s.productName.toLowerCase().includes(q) ||
        s.sku.toLowerCase().includes(q) ||
        s.batchNo.toLowerCase().includes(q) ||
        (s.branchCode && s.branchCode.toLowerCase().includes(q)) ||
        (s.branchName && s.branchName.toLowerCase().includes(q)) ||
        s.inspectorName.toLowerCase().includes(q)
      );
    })
  );

  let filteredFraudCases = $derived(
    fraudCases.filter((c) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.productName.toLowerCase().includes(q) ||
        c.cashierName.toLowerCase().includes(q) ||
        (c.branchCode && c.branchCode.toLowerCase().includes(q)) ||
        (c.branchName && c.branchName.toLowerCase().includes(q)) ||
        (c.personInCharge && c.personInCharge.toLowerCase().includes(q)) ||
        (c.categoryLabel && c.categoryLabel.toLowerCase().includes(q)) ||
        c.suspectedModus.toLowerCase().includes(q)
      );
    })
  );

  let filteredVoidItems = $derived(
    voidItems.filter((v) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        v.productName.toLowerCase().includes(q) ||
        v.invoiceNo.toLowerCase().includes(q) ||
        v.cashierName.toLowerCase().includes(q) ||
        (v.branchCode && v.branchCode.toLowerCase().includes(q)) ||
        (v.branchName && v.branchName.toLowerCase().includes(q)) ||
        v.voidReason.toLowerCase().includes(q)
      );
    })
  );

  function openFraudDetail(c: FraudCorrelationRow) {
    selectedFraudCase = c;
    isFraudModalOpen = true;
  }

  function openShiftDetail(s: ShiftAuditRow) {
    selectedShiftAudit = s;
    isShiftModalOpen = true;
  }
</script>

<svelte:head>
  <title>Audit & Rekonsiliasi Sistem | Apoteku</title>
</svelte:head>

<div class="space-y-6 pb-12">
  <!-- 1. HEADER HALAMAN -->
  <PageHeader
    title="Pusat Audit & Rekonsiliasi"
    subtitle="Pencocokan mutasi stok, rekonsiliasi kasir, dan deteksi anomali fraud"
  >
    {#snippet actions()}
      <div class="flex items-center gap-2.5">
        {#if authStore.canSelectBranch}
          <div class="w-56">
            <Select
              value={selectedBranchId}
              onchange={(val) => {
                selectedBranchId = val;
                loadAllAuditData(val);
              }}
              options={[
                { value: "ALL", label: "Semua Cabang Apotek" },
                ...branches.map((b) => ({ value: b.id, label: b.name }))
              ]}
            />
          </div>
        {:else}
          <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs">
            <Store class="w-3.5 h-3.5 text-brand-blue" />
            <span>{authStore.user?.branchName || "Apotek Hafidz Farma"}</span>
          </div>
        {/if}

        <button
          type="button"
          onclick={() => loadAllAuditData(selectedBranchId)}
          class="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
          title="Segarkan data audit"
        >
          <RotateCcw class="w-4 h-4 {isLoading ? 'animate-spin' : ''}" />
        </button>
      </div>
    {/snippet}
  </PageHeader>

  <!-- 2. HASIL AKHIR (RINGKAS & HUMANIS - JANGAN OVERTEXT) -->
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <!-- Card 1: Selisih Kas Kasir -->
    <div class="p-4 rounded-2xl border {totalCashDiscrepancy < 0 ? 'bg-rose-50/40 border-rose-200' : totalCashDiscrepancy > 0 ? 'bg-amber-50/40 border-amber-200' : 'bg-emerald-50/40 border-emerald-200'} flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-600">Selisih Kas Laci</span>
        <div class="p-1.5 rounded-lg {totalCashDiscrepancy < 0 ? 'bg-rose-100 text-rose-700' : totalCashDiscrepancy > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}">
          <DollarSign class="w-4 h-4" />
        </div>
      </div>
      <div class="mt-2">
        <div class="text-2xl font-black font-mono tracking-tight {totalCashDiscrepancy < 0 ? 'text-rose-700' : totalCashDiscrepancy > 0 ? 'text-amber-700' : 'text-emerald-700'}">
          {totalCashDiscrepancy === 0 ? "Rp 0 (Pas)" : `${totalCashDiscrepancy > 0 ? '+' : ''}${formatRupiah(totalCashDiscrepancy)}`}
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">
          {totalCashDiscrepancy < 0 ? 'Kas fisik laci tekor dari sistem' : totalCashDiscrepancy > 0 ? 'Uang fisik laci surplus' : 'Kas laci seimbang klop'}
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
        <span class="text-slate-500 font-medium">Status Rekonsiliasi</span>
        <span class="font-bold {totalCashDiscrepancy < 0 ? 'text-rose-600' : totalCashDiscrepancy > 0 ? 'text-amber-600' : 'text-emerald-600'}">
          {totalCashDiscrepancy < 0 ? 'Ada Tekor Kasir' : totalCashDiscrepancy > 0 ? 'Surplus Laci' : 'Seimbang Sempurna'}
        </span>
      </div>
    </div>

    <!-- Card 2: Selisih Stok Obat (Defisit & Surplus) -->
    <div class="p-4 rounded-2xl border {totalStockLossValue > 0 ? 'bg-rose-50/40 border-rose-200' : 'bg-emerald-50/40 border-emerald-200'} flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-600">Selisih Stok Fisik</span>
        <div class="p-1.5 rounded-lg {totalStockLossValue > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}">
          <Package class="w-4 h-4" />
        </div>
      </div>
      <div class="mt-2">
        <div class="text-2xl font-black font-mono tracking-tight {totalStockLossValue > 0 ? 'text-rose-700' : 'text-emerald-700'}">
          {totalDeficitUnits > 0 ? `-${totalDeficitUnits} Unit` : '0 Unit'}
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">
          {#if totalDeficitUnits > 0 || totalSurplusUnits > 0}
            <span class="text-rose-600 font-semibold">{totalDeficitUnits} defisit</span>
            {#if totalSurplusUnits > 0}
              <span> &bull; </span>
              <span class="text-amber-600 font-semibold">+{totalSurplusUnits} surplus</span>
            {/if}
          {:else}
            Semua {stockAudits.length} item fisik sesuai sistem
          {/if}
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
        <span class="text-slate-500 font-medium">Beban Kerugian HPP</span>
        <span class="font-bold {totalStockLossValue > 0 ? 'text-rose-600' : 'text-emerald-600'}">
          {totalStockLossValue > 0 ? formatRupiah(totalStockLossValue) : 'Rp 0'}
        </span>
      </div>
    </div>

    <!-- Card 3: Temuan & Anomali Sistem -->
    <div class="p-4 rounded-2xl border {highRiskCasesCount > 0 ? 'bg-purple-50/40 border-purple-200' : 'bg-emerald-50/40 border-emerald-200'} flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-600">Anomali & Temuan Audit</span>
        <div class="p-1.5 rounded-lg {highRiskCasesCount > 0 ? 'bg-purple-100 text-purple-700' : 'bg-emerald-100 text-emerald-700'}">
          <ShieldAlert class="w-4 h-4" />
        </div>
      </div>
      <div class="mt-2">
        <div class="text-2xl font-black font-mono tracking-tight {highRiskCasesCount > 0 ? 'text-purple-800' : 'text-emerald-700'}">
          {fraudCases.length} Temuan
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">
          {#if highRiskCasesCount > 0}
            <span class="text-purple-700 font-semibold">{highRiskCasesCount} temuan prioritas</span> verifikasi opname
          {:else}
            Tidak ada selisih kritis terdeteksi
          {/if}
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
        <span class="text-slate-500 font-medium">Status Verifikasi</span>
        <span class="font-bold {highRiskCasesCount > 0 ? 'text-purple-700' : 'text-emerald-600'}">
          {highRiskCasesCount > 0 ? 'Perlu Kroscek SOP' : 'Terkontrol'}
        </span>
      </div>
    </div>

    <!-- Card 4: Akurasi Pembukuan Sistem -->
    <div class="p-4 rounded-2xl border {stockAudits.length + shiftAudits.length === 0 ? 'bg-slate-50/40 border-slate-200' : totalAuditAccuracyPercent >= 80 ? 'bg-blue-50/40 border-blue-200' : totalAuditAccuracyPercent >= 50 ? 'bg-amber-50/40 border-amber-200' : 'bg-rose-50/40 border-rose-200'} flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-600">Akurasi Pembukuan</span>
        <div class="p-1.5 rounded-lg {auditIntegrityStatus.bgBadgeClass}">
          <CheckCircle2 class="w-4 h-4" />
        </div>
      </div>
      <div class="mt-2">
        <div class="text-2xl font-black font-mono tracking-tight {auditIntegrityStatus.colorClass}">
          {stockAudits.length + shiftAudits.length === 0 ? "-" : `${totalAuditAccuracyPercent}%`}
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">
          {auditIntegrityStatus.desc}
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
        <span class="text-slate-500 font-medium">Integritas Data</span>
        <span class="font-bold {auditIntegrityStatus.colorClass}">{auditIntegrityStatus.label}</span>
      </div>
    </div>
  </div>

  <!-- 3. TAB NAVIGASI AUDIT -->
  <div class="flex items-center gap-2 border-b border-slate-200 overflow-x-auto no-scrollbar text-xs font-bold">
    <button
      type="button"
      onclick={() => {
        activeTab = "FRAUD";
        searchQuery = "";
      }}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'FRAUD' ? 'text-purple-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <ShieldAlert class="w-4 h-4" />
        <span>1. Temuan & Alur Audit</span>
        {#if fraudCases.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-700 font-bold">{fraudCases.length}</span>
        {/if}
      </div>
      {#if activeTab === "FRAUD"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-600 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => {
        activeTab = "CASH";
        searchQuery = "";
      }}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'CASH' ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <DollarSign class="w-4 h-4" />
        <span>2. Rekonsiliasi Kasir</span>
        {#if totalCashDiscrepancy !== 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-rose-100 text-rose-700 font-bold">Ada Selisih</span>
        {/if}
      </div>
      {#if activeTab === "CASH"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => {
        activeTab = "STOCK";
        searchQuery = "";
      }}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'STOCK' ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Package class="w-4 h-4" />
        <span>3. Stok Opname</span>
        {#if totalDiscrepantItemsCount > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-rose-100 text-rose-700 font-bold">
            {totalDiscrepantItemsCount} Item Selisih
          </span>
        {:else if stockAudits.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-700 font-bold">
            Semua Sesuai
          </span>
        {/if}
      </div>
      {#if activeTab === "STOCK"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => {
        activeTab = "VOID";
        searchQuery = "";
      }}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'VOID' ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Ban class="w-4 h-4" />
        <span>4. Log Pembatalan Kasir</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700 font-bold">{voidItems.length}</span>
      </div>
      {#if activeTab === "VOID"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 rounded-full"></div>
      {/if}
    </button>
  </div>

  <!-- 4. KONTEN TAB: 1. MATRIKS TEMUAN & ALUR AUDIT -->
  {#if activeTab === "FRAUD"}
    <DataTable
      title="Matriks Temuan & Alur Audit"
      subtitle="Temuan selisih fisik opname dan rekonsiliasi kas"
      searchPlaceholder="Cari obat, petugas, atau kategori temuan..."
      bind:searchValue={searchQuery}
      totalCount={filteredFraudCases.length}
      currentPage={1}
      totalPages={1}
      pageSize={15}
      onPageChange={() => {}}
      onSearchChange={() => {}}
      isLoading={isLoading}
      emptyText={searchQuery ? `Tidak ada temuan audit yang cocok dengan "${searchQuery}".` : "Tidak ditemukan anomali atau selisih data yang belum terekonsiliasi."}
      emptyIcon={CheckCircle2}
    >
      {#snippet header()}
        <th class="py-3 px-4 text-left">Waktu</th>
        <th class="py-3 px-4 text-left">Petugas</th>
        <th class="py-3 px-4 text-left">Terdampak</th>
        <th class="py-3 px-4 text-center">Selisih</th>
        <th class="py-3 px-4 text-left">Temuan</th>
        <th class="py-3 px-4 text-center">Prioritas</th>
        <th class="py-3 px-4 text-center">Alur</th>
      {/snippet}

      {#snippet rows()}
        {#each filteredFraudCases as c}
          <tr class="hover:bg-purple-50/30 transition-colors">
            <td class="py-3 px-4 max-w-[120px]">
              <div class="font-bold text-slate-900 text-xs">{c.date}</div>
              <div class="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5" title={c.branchName || "Apotek Hafidz Farma"}>
                <Store class="w-3 h-3 text-brand-blue shrink-0" />
                <span class="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/70">{c.branchCode || "HF6"}</span>
              </div>
            </td>
            <td class="py-3 px-4 max-w-[200px] min-w-[160px]">
              <div class="font-bold text-slate-800 text-xs flex items-center gap-1">
                <span>{c.personInCharge || c.cashierName}</span>
              </div>
              <div class="text-[10px] text-purple-700 font-semibold">{c.shiftName}</div>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900 text-xs">{c.productName}</div>
              {#if c.referenceDoc || c.invoiceRef}
                <div class="text-[10px] font-mono text-slate-500">Ref: {c.referenceDoc || c.invoiceRef}</div>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              {#if c.stockDifferenceQty !== 0}
                <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-mono font-bold text-xs">
                  <span>{c.stockDifferenceQty} Unit</span>
                </div>
                <div class="text-[10px] text-rose-600 mt-0.5">-{formatRupiah(c.stockLostValue)}</div>
              {:else if c.cashDifferenceAmount !== 0}
                <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-mono font-bold text-xs">
                  <span>Tekor Kas</span>
                </div>
                <div class="text-[10px] text-rose-600 mt-0.5">{formatRupiah(c.cashDifferenceAmount)}</div>
              {:else}
                <span class="text-xs text-slate-400">-</span>
              {/if}
            </td>
            <td class="py-3 px-4 max-w-[220px]">
              <div class="font-semibold text-slate-900 text-xs">{c.categoryLabel || c.suspectedModus}</div>
              <div class="text-[10px] text-slate-500 truncate mt-0.5">{c.auditExplanation || c.evidenceNotes}</div>
            </td>
            <td class="py-3 px-4 text-center">
              {#if (c.severityLevel || c.riskLevel) === "TINGGI"}
                <Badge type="DANGER" label="PRIORITAS TINGGI" />
              {:else if (c.severityLevel || c.riskLevel) === "SEDANG"}
                <Badge type="WARNING" label="SEDANG" />
              {:else}
                <Badge type="INFO" label="NORMAL" />
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <button
                type="button"
                onclick={() => openFraudDetail(c)}
                class="px-2.5 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
              >
                <Eye class="w-3.5 h-3.5" />
                <span>Lihat Alur</span>
              </button>
            </td>
          </tr>
        {/each}
      {/snippet}
    </DataTable>
  {/if}

  <!-- 5. KONTEN TAB: 2. REKONSILIASI KAS LACI (SHIFT) -->
  {#if activeTab === "CASH"}
    <DataTable
      title="Rekonsiliasi Uang Kas Laci Kasir"
      subtitle="Perbandingan uang nyata terhadap penjualan dan kas kecil"
      searchPlaceholder="Cari shift atau nama kasir..."
      bind:searchValue={searchQuery}
      totalCount={filteredShiftAudits.length}
      currentPage={1}
      totalPages={1}
      pageSize={15}
      onPageChange={() => {}}
      onSearchChange={() => {}}
      isLoading={isLoading}
      emptyText={searchQuery ? `Tidak ada riwayat shift yang cocok dengan "${searchQuery}".` : "Belum ada riwayat shift kasir tercatat."}
      emptyIcon={DollarSign}
    >
      {#snippet header()}
        <th class="py-3 px-4 text-left">Shift & Kasir</th>
        <th class="py-3 px-4 text-right">Modal</th>
        <th class="py-3 px-4 text-right">Jual (+)</th>
        <th class="py-3 px-4 text-right">Kas (-)</th>
        <th class="py-3 px-4 text-right">Saldo</th>
        <th class="py-3 px-4 text-right">Fisik</th>
        <th class="py-3 px-4 text-right">Selisih</th>
        <th class="py-3 px-4 text-center">Status</th>
        <th class="py-3 px-4 text-center">Detail</th>
      {/snippet}

      {#snippet rows()}
        {#each filteredShiftAudits as s}
          <tr class="hover:bg-slate-50/60 transition-colors">
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <span>{s.shiftName}</span>
                {#if s.branchCode && s.branchCode !== "-"}
                  <span class="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200/70 text-[10px]" title={s.branchName}>{s.branchCode}</span>
                {/if}
              </div>
              <div class="text-[11px] text-slate-800 flex items-center gap-1.5 mt-0.5 font-medium">
                <User class="w-3.5 h-3.5 text-brand-blue shrink-0" />
                <span class="font-semibold text-slate-900">{s.cashierName}</span>
              </div>
              <div class="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                <Clock class="w-3 h-3 text-slate-400 shrink-0" />
                <span>{s.date}</span>
              </div>
            </td>
            <td class="py-3 px-4 text-right font-mono text-xs text-slate-600">{formatRupiah(s.initialCash)}</td>
            <td class="py-3 px-4 text-right font-mono text-xs font-semibold text-emerald-700">+{formatRupiah(s.cashSales)}</td>
            <td class="py-3 px-4 text-right font-mono text-xs font-semibold text-rose-600">-{formatRupiah(s.cashOut)}</td>
            <td class="py-3 px-4 text-right font-mono text-xs font-bold text-slate-900">{formatRupiah(s.expectedCash)}</td>
            <td class="py-3 px-4 text-right font-mono text-xs font-black text-brand-blue">{formatRupiah(s.actualCash)}</td>
            <td class="py-3 px-4 text-right font-mono text-xs font-bold {s.cashDifference < 0 ? 'text-rose-600' : s.cashDifference > 0 ? 'text-amber-600' : 'text-emerald-600'}">
              {s.cashDifference === 0 ? "Pas (Rp 0)" : `${s.cashDifference > 0 ? '+' : ''}${formatRupiah(s.cashDifference)}`}
            </td>
            <td class="py-3 px-4 text-center">
              {#if s.status === "SEIMBANG"}
                <Badge type="SUCCESS" label="SEIMBANG" />
              {:else if s.status === "TEKOR"}
                <Badge type="DANGER" label="TEKOR" />
              {:else if s.status === "SURPLUS"}
                <Badge type="WARNING" label="LEBIH" />
              {:else}
                <Badge type="INFO" label="AKTIF" />
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <button
                type="button"
                onclick={() => openShiftDetail(s)}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                title="Buka rincian kas shift"
              >
                <Eye class="w-3.5 h-3.5" />
              </button>
            </td>
          </tr>
        {/each}
      {/snippet}
    </DataTable>
  {/if}

  <!-- 5. KONTEN TAB: 3. REKONSILIASI STOK OBAT (OPNAME) -->
  {#if activeTab === "STOCK"}
    <div class="flex items-center gap-2 overflow-x-auto text-xs font-semibold pb-1">
      <span class="text-slate-500 text-xs mr-1 shrink-0">Filter Status:</span>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "ALL")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        Semua Data ({stockAudits.length})
      </button>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "DIFF")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'DIFF' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white border-slate-200 text-rose-700 hover:bg-rose-50'}"
      >
        Hanya Selisih ({totalDiscrepantItemsCount})
      </button>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "DEFICIT")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'DEFICIT' ? 'bg-rose-700 text-white border-rose-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        Defisit / Hilang ({stockAudits.filter((s) => s.differenceQty < 0).length})
      </button>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "SURPLUS")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'SURPLUS' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        Surplus / Lebih ({stockAudits.filter((s) => s.differenceQty > 0).length})
      </button>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "MATCHED")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'MATCHED' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        Sesuai / Klop ({totalMatchedItemsCount})
      </button>
    </div>

    <DataTable
      title="Rekonsiliasi Mutasi & Stok Obat"
      subtitle="Perbandingan stok fisik hasil opname terhadap saldo sistem"
      searchPlaceholder="Cari nama obat, sku, atau no batch..."
      bind:searchValue={searchQuery}
      totalCount={filteredStockAudits.length}
      currentPage={1}
      totalPages={1}
      pageSize={15}
      onPageChange={() => {}}
      onSearchChange={() => {}}
      isLoading={isLoading}
      emptyText={searchQuery ? `Tidak ada data opname yang cocok dengan "${searchQuery}".` : "Belum ada riwayat stock opname tercatat."}
      emptyIcon={Package}
    >
      {#snippet header()}
        <th class="py-3 px-4 text-left">Obat</th>
        <th class="py-3 px-4 text-left">Batch</th>
        <th class="py-3 px-4 text-center">Sistem</th>
        <th class="py-3 px-4 text-center">Fisik</th>
        <th class="py-3 px-4 text-center">Selisih</th>
        <th class="py-3 px-4 text-right">Nilai HPP</th>
        <th class="py-3 px-4 text-center">Status</th>
        <th class="py-3 px-4 text-left">Petugas</th>
      {/snippet}

      {#snippet rows()}
        {#each filteredStockAudits as st}
          <tr class="hover:bg-slate-50/60 transition-colors">
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900 text-xs">{st.productName}</div>
              <div class="text-[10px] font-mono text-slate-400">{st.sku}</div>
            </td>
            <td class="py-3 px-4 font-mono text-xs text-slate-600">{st.batchNo}</td>
            <td class="py-3 px-4 text-center font-mono font-semibold text-slate-700">{st.systemQty} {st.unit}</td>
            <td class="py-3 px-4 text-center font-mono font-bold text-brand-blue">{st.actualQty} {st.unit}</td>
            <td class="py-3 px-4 text-center font-mono font-bold {st.differenceQty < 0 ? 'text-rose-600' : st.differenceQty > 0 ? 'text-amber-600' : 'text-emerald-600'}">
              {st.differenceQty === 0 ? '0' : `${st.differenceQty > 0 ? '+' : ''}${st.differenceQty}`} {st.unit}
            </td>
            <td class="py-3 px-4 text-right font-mono text-xs font-bold {st.differenceQty < 0 ? 'text-rose-600' : st.differenceQty > 0 ? 'text-amber-600' : 'text-slate-400'}">
              {#if st.differenceQty < 0}
                -{formatRupiah(st.lostAmount)}
              {:else if st.differenceQty > 0}
                +{formatRupiah(st.lostAmount)}
              {:else}
                Rp 0
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              {#if st.status === "SESUAI"}
                <Badge type="SUCCESS" label="SESUAI" />
              {:else if st.status === "DEFISIT"}
                <Badge type="DANGER" label="DEFISIT / HILANG" />
              {:else}
                <Badge type="WARNING" label="SURPLUS" />
              {/if}
            </td>
            <td class="py-3 px-4 text-xs text-slate-600">
              <div class="font-medium">{st.inspectorName}</div>
              <div class="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                <span>{st.date}</span>
                {#if st.branchCode && st.branchCode !== "-"}
                  <span class="text-slate-300">&bull;</span>
                  <span class="font-mono font-bold text-slate-700 bg-slate-100 px-1 py-0.2 rounded border border-slate-200/70 text-[9px]" title={st.branchName}>{st.branchCode}</span>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      {/snippet}
    </DataTable>
  {/if}

  <!-- 5. KONTEN TAB: 4. LOG PEMBATALAN KASIR (NOLKAN & VOID) -->
  {#if activeTab === "VOID"}
    <DataTable
      title="Log Pembatalan di Kasir"
      subtitle="Item obat yang dinolkan di keranjang kasir"
      searchPlaceholder="Cari obat, no faktur nota, atau kasir..."
      bind:searchValue={searchQuery}
      totalCount={filteredVoidItems.length}
      currentPage={1}
      totalPages={1}
      pageSize={15}
      onPageChange={() => {}}
      onSearchChange={() => {}}
      isLoading={isLoading}
      emptyText={searchQuery ? `Tidak ada data pembatalan yang cocok dengan "${searchQuery}".` : "Tidak ada baris pembatalan atau item dinolkan."}
      emptyIcon={Ban}
    >
      {#snippet header()}
        <th class="py-3 px-4 text-left">Faktur</th>
        <th class="py-3 px-4 text-left">Kasir</th>
        <th class="py-3 px-4 text-left">Rincian</th>
        <th class="py-3 px-4 text-center">Kuantitas</th>
        <th class="py-3 px-4 text-right">Nilai</th>
        <th class="py-3 px-4 text-center">Jenis</th>
        <th class="py-3 px-4 text-left">Alasan</th>
      {/snippet}

      {#snippet rows()}
        {#each filteredVoidItems as vi}
          <tr class="hover:bg-slate-50/60 transition-colors">
            <td class="py-3 px-4 max-w-[230px]">
              <div class="font-mono font-bold text-slate-900 text-xs">{vi.invoiceNo}</div>
              <div class="text-[10px] text-slate-500">{vi.createdAt}</div>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-800 text-xs flex items-center gap-1">
                <span>{vi.cashierName}</span>
                {#if vi.branchCode && vi.branchCode !== "-"}
                  <span class="font-mono font-bold text-slate-700 bg-slate-100 px-1 py-0.2 rounded border border-slate-200/70 text-[9px]" title={vi.branchName}>{vi.branchCode}</span>
                {/if}
              </div>
              <div class="text-[10px] text-slate-500">{vi.customerName}</div>
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900 text-xs">{vi.productName}</div>
              {#if vi.batchNo && vi.batchNo !== "-"}
                <div class="text-[10px] font-mono text-slate-400">Batch: {vi.batchNo}</div>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              {#if vi.voidType === "NOLKAN_ITEM"}
                <span class="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-mono font-bold text-xs">
                  {vi.originalQty} &rarr; 0 {vi.unit}
                </span>
              {:else}
                <span class="text-xs font-semibold text-slate-500">1 Nota</span>
              {/if}
            </td>
            <td class="py-3 px-4 text-right font-mono text-xs font-bold text-rose-600">
              {formatRupiah(vi.lostSubtotal)}
            </td>
            <td class="py-3 px-4 text-center">
              {#if vi.voidType === "NOLKAN_ITEM"}
                <Badge type="WARNING" label="NOLKAN ITEM" />
              {:else}
                <Badge type="DANGER" label="NOTA VOID" />
              {/if}
            </td>
            <td class="py-3 px-4 text-xs italic text-slate-600 max-w-[200px]">
              "{vi.voidReason}"
            </td>
          </tr>
        {/each}
      {/snippet}
    </DataTable>
  {/if}
</div>

<!-- MODAL DETAIL ALUR TEMUAN AUDIT -->
{#if isFraudModalOpen && selectedFraudCase}
  <div
    use:portal
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
    onclick={(e) => {
      if (e.target === e.currentTarget) isFraudModalOpen = false;
    }}
    onkeydown={(e) => {
      if (e.key === "Escape") isFraudModalOpen = false;
    }}
    role="dialog"
    tabindex="-1"
  >
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
      <!-- Modal Header -->
      <div class="p-4 bg-purple-50/80 border-b border-purple-100 flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <ShieldAlert class="w-5 h-5 text-purple-700" />
          <div>
            <h3 class="font-bold text-purple-950 text-sm">Rincian Alur Temuan Audit & Rekonsiliasi</h3>
            <p class="text-[11px] text-purple-800/80 mt-0.5">Penelusuran kronologi fisik vs sistem secara objektif dan faktual</p>
          </div>
        </div>
        <button
          onclick={() => (isFraudModalOpen = false)}
          class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Modal Body (Scrollable) -->
      <div class="p-5 space-y-4 text-xs overflow-y-auto">
        <!-- 1. Metadata Ringkas -->
        <div class="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div>
            <div class="text-[10px] text-slate-400 uppercase font-semibold">Objek / Obat Terdampak</div>
            <div class="font-bold text-slate-900 text-sm mt-0.5">{selectedFraudCase.productName}</div>
            {#if selectedFraudCase.docNumber}
              <div class="text-[10px] text-slate-500 font-mono mt-0.5">{selectedFraudCase.docNumber}</div>
            {/if}
          </div>
          <div>
            <div class="text-[10px] text-slate-400 uppercase font-semibold">Penanggung Jawab / Cabang</div>
            <div class="font-bold text-slate-900 mt-0.5">{selectedFraudCase.personInCharge || selectedFraudCase.cashierName}</div>
            <div class="text-[10px] text-purple-700 font-medium mt-0.5 flex items-center gap-1.5">
              <span>{selectedFraudCase.shiftName}</span>
              <span class="text-slate-300">&bull;</span>
              <span class="font-mono font-bold text-slate-700 bg-slate-200/80 px-1 py-0.2 rounded" title={selectedFraudCase.branchName}>{selectedFraudCase.branchCode || "HF6"}</span>
            </div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400 uppercase font-semibold">
              {selectedFraudCase.stockDifferenceQty !== 0 ? "Selisih Fisik Nyata" : "Selisih Kas Laci"}
            </div>
            <div class="font-black text-rose-600 mt-0.5">
              {#if selectedFraudCase.stockDifferenceQty !== 0}
                {selectedFraudCase.stockDifferenceQty} Unit (-{formatRupiah(selectedFraudCase.stockLostValue)})
              {:else if selectedFraudCase.cashDifferenceAmount !== 0}
                Tekor {formatRupiah(selectedFraudCase.cashDifferenceAmount)}
              {:else}
                -
              {/if}
            </div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400 uppercase font-semibold">Kategori Temuan</div>
            <div class="font-bold text-slate-800 mt-0.5">
              {selectedFraudCase.categoryLabel || selectedFraudCase.suspectedModus}
            </div>
          </div>
        </div>

        <!-- 2. Alur Kronologi Temuan (Audit Trail Step-by-Step) -->
        <div>
          <div class="font-bold text-slate-900 mb-2 flex items-center gap-1.5">
            <ArrowRight class="w-3.5 h-3.5 text-brand-blue" />
            <span>Alur Kronologis Temuan Sistem:</span>
          </div>
          {#if selectedFraudCase.trailSteps && selectedFraudCase.trailSteps.length > 0}
            <div class="space-y-2">
              {#each selectedFraudCase.trailSteps as step}
                <div class="p-3 rounded-xl border {step.status === 'DEFICIT' ? 'bg-rose-50/50 border-rose-200 text-rose-950' : step.status === 'WARNING' ? 'bg-amber-50/50 border-amber-200 text-amber-950' : 'bg-slate-50 border-slate-200 text-slate-800'}">
                  <div class="flex items-center gap-2 mb-1">
                    <span class="w-4 h-4 rounded-full {step.status === 'DEFICIT' ? 'bg-rose-200 text-rose-800' : step.status === 'WARNING' ? 'bg-amber-200 text-amber-800' : 'bg-slate-200 text-slate-700'} flex items-center justify-center font-bold text-[9px] shrink-0">
                      {step.stepNo}
                    </span>
                    <span class="font-bold text-xs">{step.title}</span>
                  </div>
                  <div class="text-[11px] leading-relaxed pl-6 text-slate-600">
                    {step.description}
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 leading-relaxed">
              {selectedFraudCase.auditExplanation || selectedFraudCase.evidenceNotes}
            </div>
          {/if}
        </div>

        <!-- 3. Rekomendasi Langkah SOP Apotek -->
        <div>
          <div class="font-bold text-slate-900 mb-1.5 flex items-center gap-1.5">
            <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600" />
            <span>Langkah Verifikasi SOP Apoteker / Manajemen:</span>
          </div>
          {#if selectedFraudCase.actionSteps && selectedFraudCase.actionSteps.length > 0}
            <ul class="space-y-2 p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 text-blue-950 text-xs">
              {#each selectedFraudCase.actionSteps as action, idx}
                <li class="flex items-start gap-2">
                  <span class="font-bold text-blue-700 shrink-0">{idx + 1}.</span>
                  <span class="leading-relaxed">{action}</span>
                </li>
              {/each}
            </ul>
          {:else}
            <div class="p-3 rounded-xl bg-blue-50/60 border border-blue-200 text-blue-900 leading-relaxed">
              {selectedFraudCase.recommendation}
            </div>
          {/if}
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
        {#if selectedFraudCase.referenceDoc || selectedFraudCase.invoiceRef}
          <div class="font-mono text-[11px] text-slate-500">Ref: {selectedFraudCase.referenceDoc || selectedFraudCase.invoiceRef}</div>
        {:else}
          <div></div>
        {/if}
        <button
          type="button"
          onclick={() => (isFraudModalOpen = false)}
          class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL DETAIL SHIFT KASIR -->
{#if isShiftModalOpen && selectedShiftAudit}
  <div
    use:portal
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
    onclick={(e) => {
      if (e.target === e.currentTarget) isShiftModalOpen = false;
    }}
    onkeydown={(e) => {
      if (e.key === "Escape") isShiftModalOpen = false;
    }}
    role="dialog"
    tabindex="-1"
  >
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
      <!-- Modal Header -->
      <div class="p-4 bg-emerald-50/80 border-b border-emerald-100 flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="p-2 rounded-xl bg-emerald-600 text-white">
            <DollarSign class="w-5 h-5" />
          </div>
          <div>
            <h3 class="font-bold text-slate-900 text-sm">Rincian Rekonsiliasi Kas Laci</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">{selectedShiftAudit.shiftName} &bull; {selectedShiftAudit.branchName}</p>
          </div>
        </div>
        <button
          onclick={() => (isShiftModalOpen = false)}
          class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Modal Body (Scrollable) -->
      <div class="p-5 space-y-3.5 text-xs overflow-y-auto">
        <!-- 1. Metadata Cabang & User Kasir -->
        <div class="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div>
            <div class="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
              <Store class="w-3 h-3 text-brand-blue" />
              <span>Cabang Apotek</span>
            </div>
            <div class="font-bold text-slate-900 text-xs mt-1">{selectedShiftAudit.branchName}</div>
            <div class="text-[10px] font-mono text-slate-400">Kode: {selectedShiftAudit.branchCode || "-"}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400 uppercase font-semibold flex items-center gap-1">
              <User class="w-3 h-3 text-brand-blue" />
              <span>Petugas / Kasir</span>
            </div>
            <div class="font-bold text-slate-900 text-xs mt-1">{selectedShiftAudit.cashierName}</div>
            <div class="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
              {#if selectedShiftAudit.cashierUsername}
                <span class="font-mono text-slate-400">@{selectedShiftAudit.cashierUsername}</span>
              {/if}
              {#if selectedShiftAudit.cashierRole}
                <span class="px-1.5 py-0.2 rounded bg-slate-200/60 text-slate-700 font-bold uppercase text-[9px]">{selectedShiftAudit.cashierRole}</span>
              {/if}
            </div>
          </div>
        </div>

        <!-- 2. Waktu Buka & Tutup Shift -->
        <div class="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-blue-50/40 border border-blue-200/60">
          <div>
            <div class="text-[10px] text-blue-700 uppercase font-bold flex items-center gap-1">
              <Clock class="w-3 h-3 text-blue-600" />
              <span>Waktu Buka Shift</span>
            </div>
            <div class="font-mono font-bold text-slate-900 text-xs mt-1">
              {selectedShiftAudit.startTimeFormatted}
            </div>
          </div>
          <div>
            <div class="text-[10px] text-blue-700 uppercase font-bold flex items-center gap-1">
              <Clock class="w-3 h-3 text-blue-600" />
              <span>Waktu Tutup Shift</span>
            </div>
            {#if selectedShiftAudit.isOpen}
              <div class="mt-1">
                <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                  Sedang Berjalan (Shift Aktif)
                </span>
              </div>
            {:else}
              <div class="font-mono font-bold text-slate-900 text-xs mt-1">
                {selectedShiftAudit.endTimeFormatted}
              </div>
            {/if}
          </div>
        </div>

        <!-- 3. Rincian Saldo Kas Laci -->
        <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
          <div class="text-[11px] font-bold text-slate-700 pb-1.5 border-b border-slate-100 flex items-center justify-between">
            <span>Rincian Mutasi Kas Fisik Laci</span>
            <span class="font-mono text-[10px] text-slate-400">Buku Kas Laci</span>
          </div>

          <div class="flex items-center justify-between">
            <span class="text-slate-600">Modal Awal Laci:</span>
            <span class="font-mono font-semibold text-slate-800">{formatRupiah(selectedShiftAudit.initialCash)}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-600">Penjualan Tunai (+):</span>
            <span class="font-mono font-semibold text-emerald-700">+{formatRupiah(selectedShiftAudit.cashSales)}</span>
          </div>
          {#if selectedShiftAudit.nonCashSales > 0}
            <div class="flex items-center justify-between text-slate-400 text-[11px]">
              <span>Penjualan Non-Tunai (EDC/QRIS):</span>
              <span class="font-mono">{formatRupiah(selectedShiftAudit.nonCashSales)}</span>
            </div>
          {/if}
          {#if selectedShiftAudit.cashOut > 0}
            <div class="flex items-center justify-between">
              <span class="text-slate-600">Pengeluaran Kas Kecil (-):</span>
              <span class="font-mono font-semibold text-rose-600">-{formatRupiah(selectedShiftAudit.cashOut)}</span>
            </div>
          {/if}
          {#if selectedShiftAudit.cashIn > 0}
            <div class="flex items-center justify-between">
              <span class="text-slate-600">Kas Masuk Lainnya (+):</span>
              <span class="font-mono font-semibold text-emerald-700">+{formatRupiah(selectedShiftAudit.cashIn)}</span>
            </div>
          {/if}
          <div class="flex items-center justify-between pt-2 border-t border-slate-100">
            <span class="font-bold text-slate-800">Kas Seharusnya (Sistem):</span>
            <span class="font-mono font-bold text-slate-900">{formatRupiah(selectedShiftAudit.expectedCash)}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-800">Uang Fisik Nyata di Laci:</span>
            <span class="font-mono font-black text-brand-blue">{formatRupiah(selectedShiftAudit.actualCash)}</span>
          </div>
        </div>

        <!-- 4. Kotak Hasil Rekonsiliasi Selisih -->
        <div class="flex items-center justify-between p-3 rounded-xl {selectedShiftAudit.cashDifference < 0 ? 'bg-rose-50 border border-rose-200 text-rose-950' : selectedShiftAudit.cashDifference > 0 ? 'bg-amber-50 border border-amber-200 text-amber-950' : 'bg-emerald-50 border border-emerald-200 text-emerald-950'}">
          <div>
            <div class="font-bold text-xs">Hasil Rekonsiliasi Kas</div>
            <div class="text-[11px] opacity-80 mt-0.5">
              {selectedShiftAudit.status === "SEIMBANG" ? "Uang fisik laci pas dan klop dengan sistem" : selectedShiftAudit.status === "TEKOR" ? "Uang fisik kurang dari saldo sistem" : selectedShiftAudit.status === "SURPLUS" ? "Uang fisik lebih banyak dari saldo sistem" : "Shift kasir masih aktif dibuka"}
            </div>
          </div>
          <div class="text-right">
            <span class="font-mono font-black text-sm">
              {selectedShiftAudit.cashDifference === 0 ? "PAS (Rp 0)" : `${selectedShiftAudit.cashDifference > 0 ? '+' : ''}${formatRupiah(selectedShiftAudit.cashDifference)}`}
            </span>
          </div>
        </div>

        <!-- 5. Catatan Kasir -->
        {#if selectedShiftAudit.notes}
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
            <div class="text-[10px] text-slate-400 uppercase font-semibold mb-0.5">Catatan Kasir Saat Tutup Shift:</div>
            <div class="italic text-xs">"{selectedShiftAudit.notes}"</div>
          </div>
        {/if}
      </div>

      <!-- Modal Footer -->
      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
        <div class="font-mono text-[10px] text-slate-400">
          ID Shift: {selectedShiftAudit.id}
        </div>
        <button
          type="button"
          onclick={() => (isShiftModalOpen = false)}
          class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}
