<script lang="ts">
  import { onMount } from "svelte";
  import {
    ShieldAlert,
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
    ArrowDownLeft,
    Wallet,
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
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { formatRupiah } from "@apoteku/core";
    import { CircleRupiahSign, RupiahSign } from "$lib/components/icons";

  // Interfaces
  interface ShiftAuditRow {
    id: string;
    shiftNumber: number;
    shiftName: string;
    date: string;
    rawDate?: string;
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
    rawDate?: string;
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
    status: "SESUAI" | "DEFISIT" | "SURPLUS" | "KOREKSI_SISTEM";
    isSystemCorrection?: boolean;
    docNumber?: string;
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
    rawDate?: string;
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
    rawDate?: string;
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

  interface FinanceAuditRow {
    id: string;
    branchId: string;
    branchCode: string;
    branchName: string;
    date: string;
    rawDate?: string;
    timeFormatted: string;
    type: "IN" | "OUT";
    category: string;
    account: string;
    accountLabel: string;
    refNumber: string;
    amount: number;
    operator: string;
    description: string;
    hasProofDoc: boolean;
    auditStatus: "VERIFIED" | "NEED_REVIEW" | "ANOMALY";
    auditReason: string;
  }

  // Reactive State
  let isLoading = $state(false);
  let branches = $state<any[]>([]);
  let selectedBranchId = $state(authStore.getInitialBranchId({ allowAll: true, fallback: "ALL" }));

  type AuditTab = "CASH" | "STOCK" | "FRAUD" | "VOID" | "FINANCE";
  let activeTab = $state<AuditTab>("FRAUD");

  bindUrlTab<AuditTab>({
    allowedTabs: ["FRAUD", "CASH", "STOCK", "VOID", "FINANCE"],
    defaultTab: "FRAUD",
    getTab: () => activeTab,
    setTab: (tab) => {
      activeTab = tab;
    }
  });
  let searchQuery = $state("");
  let stockFilterStatus = $state<"ALL" | "DIFF" | "DEFICIT" | "SURPLUS" | "MATCHED" | "SYSTEM">("ALL");
  let currentPage = $state(1);
  let pageSize = $state(10);

  // Raw Data State
  let shiftAudits = $state<ShiftAuditRow[]>([]);
  let stockAudits = $state<StockOpnameAuditRow[]>([]);
  let fraudCases = $state<FraudCorrelationRow[]>([]);
  let voidItems = $state<VoidAuditRow[]>([]);
  let financeAudits = $state<FinanceAuditRow[]>([]);

  // Modal State
  let selectedFraudCase = $state<FraudCorrelationRow | null>(null);
  let isFraudModalOpen = $state(false);
  let selectedShiftAudit = $state<ShiftAuditRow | null>(null);
  let isShiftModalOpen = $state(false);
  let selectedFinanceAudit = $state<FinanceAuditRow | null>(null);
  let isFinanceModalOpen = $state(false);

  // Filter & Verification State untuk Tab 5: Audit Keuangan
  let financeAccountFilter = $state<"ALL" | "KAS_LACI" | "KAS_BRANKAS" | "BANK_TRANSFER">("ALL");
  let financeTypeFilter = $state<"ALL" | "IN" | "OUT">("ALL");
  let financeStatusFilter = $state<"ALL" | "ANOMALY" | "NEED_REVIEW" | "VERIFIED">("ALL");
  let verifiedFinanceIds = $state<Set<string>>(new Set());
  let financeAuditNotes = $state<Record<string, string>>({});

  // Filter Periode Tanggal & Arsip Verifikasi Temuan Audit
  let datePreset = $state<"ALL" | "TODAY" | "7D" | "30D" | "CUSTOM">("ALL");
  let startDate = $state<string>("");
  let endDate = $state<string>("");
  let showArchivedFindings = $state(false);
  let archivedFindingIds = $state<Set<string>>(new Set());
  let findingAuditNotes = $state<Record<string, string>>({});

  const AUDIT_STORAGE_KEY = "apoteku_audit_resolved_v1";

  function loadAuditPersistence() {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.archivedFindingIds)) {
        archivedFindingIds = new Set(parsed.archivedFindingIds);
      }
      if (parsed.findingAuditNotes && typeof parsed.findingAuditNotes === "object") {
        findingAuditNotes = parsed.findingAuditNotes;
      }
      if (Array.isArray(parsed.verifiedFinanceIds)) {
        verifiedFinanceIds = new Set(parsed.verifiedFinanceIds);
      }
      if (parsed.financeAuditNotes && typeof parsed.financeAuditNotes === "object") {
        financeAuditNotes = parsed.financeAuditNotes;
      }
    } catch (_) {}
  }

  function saveAuditPersistence() {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        AUDIT_STORAGE_KEY,
        JSON.stringify({
          archivedFindingIds: Array.from(archivedFindingIds),
          findingAuditNotes,
          verifiedFinanceIds: Array.from(verifiedFinanceIds),
          financeAuditNotes
        })
      );
    } catch (_) {}
  }

  function toLocalYmd(input?: string): string | null {
    if (!input || input === "-") return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function isWithinDateRange(rawDate?: string): boolean {
    if (!startDate && !endDate) return true;
    const ymd = toLocalYmd(rawDate);
    if (!ymd) return true;
    if (startDate && ymd < startDate) return false;
    if (endDate && ymd > endDate) return false;
    return true;
  }

  function applyDatePreset(preset: "ALL" | "TODAY" | "7D" | "30D") {
    datePreset = preset;
    if (preset === "ALL") {
      startDate = "";
      endDate = "";
      return;
    }
    const now = new Date();
    const endYmd = toLocalYmd(now.toISOString()) || "";
    const start = new Date(now);
    if (preset === "7D") start.setDate(start.getDate() - 6);
    else if (preset === "30D") start.setDate(start.getDate() - 29);
    startDate = toLocalYmd(start.toISOString()) || "";
    endDate = endYmd;
  }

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
              rawDate: s.createdAt || undefined,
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
                  rawDate: s.createdAt || undefined,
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
                  voidReason: it.voidReason || "Dinolkan di keranjang kasir"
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
                  rawDate: ps.createdAt ? new Date(ps.createdAt).toISOString() : undefined,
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
                  voidReason: it.voidReason || "Dinolkan di keranjang kasir"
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
            rawDate: sh.startTime || undefined,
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
          const docNum = String(adj.docNumber || adj.adjustmentNumber || "");
          const reasonText = String(adj.reason || "");
          const isSystemCorrection =
            reasonText.startsWith("[KOREKSI_SISTEM]") || docNum.startsWith("SO-20261230");
          for (const item of (adj.items || [])) {
            const sys = Number(item.systemQty || 0);
            const act = Number(item.actualQty || 0);
            const diff = Number(item.differenceQty !== undefined ? item.differenceQty : act - sys);
            const cost = Number(item.costPerUnit || 0);
            let st: StockOpnameAuditRow["status"] = "SESUAI";
            if (isSystemCorrection && diff !== 0) st = "KOREKSI_SISTEM";
            else if (diff < 0) st = "DEFISIT";
            else if (diff > 0) st = "SURPLUS";

            compiledStockList.push({
              id: item.id,
              date: adjDate,
              rawDate: adj.adjustmentDate || adj.date || undefined,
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
              isSystemCorrection,
              docNumber: docNum || undefined,
              notes: item.notes || adj.reason || undefined,
              inspectorName: adj.performedByName || adj.operator || "Petugas Apotek"
            });
          }
        }
      }
      stockAudits = compiledStockList;

      // ----------------------------------------------------
      // D. OLAH DATA 4: Audit Keuangan & Arus Kas
      // ----------------------------------------------------
      const compiledFinanceList: FinanceAuditRow[] = [];
      const cfEntries = Array.isArray(cashflowRes?.data?.entries) ? cashflowRes.data.entries : [];
      for (const cf of cfEntries) {
        if (targetBranch !== "ALL" && cf.branchId && cf.branchId !== targetBranch) continue;

        const hasDoc = Boolean(
          cf.refNumber &&
          cf.refNumber !== "-" &&
          cf.refNumber.trim().length > 0 &&
          cf.refNumber !== "MANUAL"
        );
        const amt = Number(cf.amount || 0);
        const acc = (cf.account || "KAS_LACI").toUpperCase();
        const isManuallyVerified = verifiedFinanceIds.has(cf.id);

        let st: FinanceAuditRow["auditStatus"] = "VERIFIED";
        let reason = "Transaksi memiliki nomor referensi resmi dan dokumen tercatat.";

        if (isManuallyVerified) {
          st = "VERIFIED";
          reason = financeAuditNotes[cf.id] || "Telah diverifikasi dan disetujui auditor.";
        } else if (!hasDoc) {
          st = "ANOMALY";
          reason = "Tidak ada nomor referensi / bukti nota fisik pengeluaran resmi.";
        } else if (cf.type === "OUT" && acc.includes("LACI") && amt > 100000) {
          st = "NEED_REVIEW";
          reason = "Pengeluaran uang tunai laci kasir bernilai signifikan (> Rp 100.000).";
        } else if (!cf.description || cf.description.trim().length < 5 || cf.category.toLowerCase().includes("lain")) {
          st = "NEED_REVIEW";
          reason = "Keterangan pengeluaran kurang spesifik, perlu klarifikasi nota fisik.";
        }

        const bCode = resolveBranchCode(cf.branchId, cf.branchName);
        let accLabel = "Kas Laci";
        if (acc.includes("BRANKAS")) accLabel = "Kas Brankas";
        else if (acc.includes("BANK") || acc.includes("BCA") || acc.includes("TRANSFER") || acc.includes("MANDIRI") || acc.includes("BRI")) accLabel = "Bank Transfer";

        compiledFinanceList.push({
          id: cf.id,
          branchId: cf.branchId,
          branchCode: bCode,
          branchName: cf.branchName || "Apotek Hafidz Farma",
          date: cf.time || "-",
          rawDate: cf.time || undefined,
          timeFormatted: cf.time || "-",
          type: cf.type as "IN" | "OUT",
          category: cf.category || "Operasional",
          account: acc,
          accountLabel: accLabel,
          refNumber: cf.refNumber || "-",
          amount: amt,
          operator: cf.operator || "Staf Keuangan",
          description: cf.description || "-",
          hasProofDoc: hasDoc,
          auditStatus: st,
          auditReason: reason
        });
      }
      financeAudits = compiledFinanceList;

      // ----------------------------------------------------
      // E. OLAH DATA 5: Analisis & Alur Temuan Audit (Audit Trail)
      // ----------------------------------------------------
      const compiledAuditFindings: FraudCorrelationRow[] = [];

      // 1. Temuan Defisit Stok Fisik pada Stock Opname (kecuali koreksi sistem/migrasi awal)
      for (const so of stockAudits) {
        if (so.isSystemCorrection) continue;
        if (so.differenceQty < 0 && !compiledAuditFindings.some((f) => f.productId === so.productId)) {
          // Cari apakah ada korelasi dengan item kasir yang dinolkan atau nota VOID
          const relatedVoid = voidItems.find(
            (vi) => vi.productName.toLowerCase().includes(so.productName.toLowerCase()) || so.productName.toLowerCase().includes(vi.productName.toLowerCase())
          );

          const absDiff = Math.abs(so.differenceQty);
          const hasVoidCorrelation = !!relatedVoid;
          const category = hasVoidCorrelation ? ("KORELASI_KASIR_OPNAME" as const) : ("DEFISIT_OPNAME" as const);
          const catLabel = hasVoidCorrelation ? "Korelasi Kasir & Fisik Minus" : "Penyesuaian Stok Minus";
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
              title: "Dampak Valuasi HPP",
              description: `Penyesuaian valuasi HPP untuk menyelaraskan saldo sistem dengan fisik rak sebesar ${formatRupiah(so.lostAmount)} (berdasarkan HPP satuan @${formatRupiah(so.costPerUnit)}).`,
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
            rawDate: so.rawDate,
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
            rawDate: sh.rawDate,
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

      // 3. Temuan Anomali Keuangan: Pengeluaran Kas Tanpa Bukti Nota Resmi
      for (const fn of financeAudits) {
        if (fn.auditStatus === "ANOMALY" && fn.type === "OUT") {
          const steps: AuditTrailStep[] = [
            {
              stepNo: 1,
              title: "Pencatatan Mutasi Kas Keluar",
              description: `Tercatat pengeluaran uang kas sebesar ${formatRupiah(fn.amount)} pada akun ${fn.accountLabel} (${fn.category}) oleh ${fn.operator}.`,
              status: "DEFICIT"
            },
            {
              stepNo: 2,
              title: "Verifikasi Kelengkapan Bukti",
              description: "Sistem mendeteksi transaksi tidak memiliki nomor dokumen referensi bukti kuitansi atau nota fisik.",
              status: "WARNING"
            }
          ];

          const explanation = `Pengeluaran kas ${formatRupiah(fn.amount)} pada ${fn.branchName} (${fn.category}) tidak menyertakan bukti nomor nota/referensi resmi.`;
          const actions = [
            `Minta bukti fisik kuitansi / struk belanja asli kepada operator yang bertugas (${fn.operator}).`,
            `Lakukan konfirmasi ke penanggung jawab kasir cabang mengenai keabsahan pengeluaran tersebut.`
          ];

          compiledAuditFindings.push({
            id: `finding-finance-${fn.id}`,
            date: fn.date,
            rawDate: fn.rawDate,
            branchId: fn.branchId,
            branchCode: fn.branchCode,
            branchName: fn.branchName,
            personInCharge: fn.operator,
            cashierName: fn.operator,
            shiftName: fn.accountLabel,
            productId: "-",
            productName: `Beban ${fn.category}`,
            docNumber: fn.refNumber !== "-" ? fn.refNumber : undefined,
            stockDifferenceQty: 0,
            stockLostValue: 0,
            cashDifferenceAmount: -fn.amount,
            voidCount: 0,
            voidLostValue: 0,
            findingCategory: "SELISIH_KAS",
            categoryLabel: "Kas Keluar Tanpa Nota",
            severityLevel: fn.amount >= 100000 ? "TINGGI" : "SEDANG",
            suspectedModus: "Pengeluaran Kas Tanpa Bukti",
            riskLevel: fn.amount >= 100000 ? "TINGGI" : "SEDANG",
            recommendation: actions[0],
            evidenceNotes: explanation,
            auditExplanation: explanation,
            trailSteps: steps,
            actionSteps: actions,
            referenceDoc: fn.refNumber !== "-" ? fn.refNumber : undefined,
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
    loadAuditPersistence();
    try {
      const branchRes = await api.erp.getBranches().catch(() => null);
      const bList = branchRes?.data || (Array.isArray(branchRes) ? branchRes : []);
      if (bList.length > 0) {
        branches = bList;
        const resolved = authStore.resolveBranchSelection(bList, {
          allowAll: true,
          currentBranchId: selectedBranchId
        });
        selectedBranchId = resolved.branchId;
      }
    } catch (_) {}
    await loadAllAuditData(selectedBranchId);
  });

  // ----------------------------------------------------
  // DATA TERFILTER PERIODE & ARSIP
  // ----------------------------------------------------
  let periodShiftAudits = $derived(shiftAudits.filter((s) => isWithinDateRange(s.rawDate)));
  let periodStockAudits = $derived(stockAudits.filter((s) => isWithinDateRange(s.rawDate)));
  let operationalStockAudits = $derived(periodStockAudits.filter((s) => !s.isSystemCorrection));
  let systemCorrectionStockCount = $derived(
    periodStockAudits.filter((s) => s.isSystemCorrection && s.differenceQty !== 0).length
  );
  let periodVoidItems = $derived(voidItems.filter((v) => isWithinDateRange(v.rawDate)));
  let periodFinanceAudits = $derived(financeAudits.filter((f) => isWithinDateRange(f.rawDate)));
  let periodFraudCasesAll = $derived(fraudCases.filter((c) => isWithinDateRange(c.rawDate)));
  let activeFraudCases = $derived(periodFraudCasesAll.filter((c) => !archivedFindingIds.has(c.id)));
  let archivedFraudCases = $derived(periodFraudCasesAll.filter((c) => archivedFindingIds.has(c.id)));
  let visibleFraudCases = $derived(showArchivedFindings ? archivedFraudCases : activeFraudCases);

  // ----------------------------------------------------
  // METRIK RINGKASAN HASIL AKHIR (Top Cards)
  // ----------------------------------------------------
  let totalCashDiscrepancy = $derived(
    periodShiftAudits.reduce((acc, s) => acc + s.cashDifference, 0)
  );

  let totalDeficitUnits = $derived(
    operationalStockAudits.filter((s) => s.differenceQty < 0).reduce((acc, s) => acc + Math.abs(s.differenceQty), 0)
  );

  let totalSurplusUnits = $derived(
    operationalStockAudits.filter((s) => s.differenceQty > 0).reduce((acc, s) => acc + s.differenceQty, 0)
  );

  let totalDiscrepantItemsCount = $derived(
    operationalStockAudits.filter((s) => s.differenceQty !== 0).length
  );

  let totalMatchedItemsCount = $derived(
    operationalStockAudits.filter((s) => s.differenceQty === 0).length
  );

  let totalStockLossValue = $derived(
    operationalStockAudits.filter((s) => s.differenceQty < 0).reduce((acc, s) => acc + s.lostAmount, 0)
  );

  let highRiskCasesCount = $derived(
    activeFraudCases.filter((c) => (c.severityLevel || c.riskLevel) === "TINGGI").length
  );

  let totalAuditAccuracyPercent = $derived.by(() => {
    const totalChecks = operationalStockAudits.length + periodShiftAudits.length;
    if (totalChecks === 0) return 100;
    const cleanChecks = operationalStockAudits.filter((s) => s.differenceQty === 0).length + periodShiftAudits.filter((s) => Math.abs(s.cashDifference) <= 500).length;
    return Math.round((cleanChecks / totalChecks) * 1000) / 10;
  });

  let auditIntegrityStatus = $derived.by(() => {
    const totalChecks = operationalStockAudits.length + periodShiftAudits.length;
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
        label: "Sangat Baik",
        colorClass: "text-emerald-700",
        borderClass: "border-emerald-200",
        bgBadgeClass: "bg-emerald-100 text-emerald-700",
        desc: "Sebagian besar fisik dan sistem seimbang"
      };
    }
    if (pct >= 70) {
      return {
        label: "Cukup Baik",
        colorClass: "text-blue-700",
        borderClass: "border-blue-200",
        bgBadgeClass: "bg-blue-100 text-blue-700",
        desc: "Mayoritas data dan fisik klop"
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
      label: "Banyak Selisih",
      colorClass: "text-rose-700",
      borderClass: "border-rose-200",
      bgBadgeClass: "bg-rose-100 text-rose-700",
      desc: "Sebagian besar memiliki selisih fisik"
    };
  });

  // Filtered views
  let filteredShiftAudits = $derived(
    periodShiftAudits.filter((s) => {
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
    periodStockAudits.filter((s) => {
      // Filter status tab
      if (stockFilterStatus === "SYSTEM") {
        if (!s.isSystemCorrection || s.differenceQty === 0) return false;
      } else {
        if (stockFilterStatus === "DIFF" && (s.differenceQty === 0 || s.isSystemCorrection)) return false;
        if (stockFilterStatus === "DEFICIT" && (s.differenceQty >= 0 || s.isSystemCorrection)) return false;
        if (stockFilterStatus === "SURPLUS" && (s.differenceQty <= 0 || s.isSystemCorrection)) return false;
        if (stockFilterStatus === "MATCHED" && s.differenceQty !== 0) return false;
      }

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
    visibleFraudCases.filter((c) => {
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
    periodVoidItems.filter((v) => {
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

  let filteredFinanceAudits = $derived(
    periodFinanceAudits.filter((f) => {
      // Filter Akun
      if (financeAccountFilter !== "ALL") {
        const acc = f.account.toUpperCase();
        if (financeAccountFilter === "KAS_LACI" && !acc.includes("LACI")) return false;
        if (financeAccountFilter === "KAS_BRANKAS" && !acc.includes("BRANKAS")) return false;
        if (financeAccountFilter === "BANK_TRANSFER" && !acc.includes("BANK") && !acc.includes("TRANSFER") && !acc.includes("BCA")) return false;
      }
      // Filter Tipe
      if (financeTypeFilter !== "ALL" && f.type !== financeTypeFilter) return false;
      // Filter Status
      if (financeStatusFilter !== "ALL" && f.auditStatus !== financeStatusFilter) return false;

      // Filter Search
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        f.description.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.refNumber.toLowerCase().includes(q) ||
        f.operator.toLowerCase().includes(q) ||
        f.accountLabel.toLowerCase().includes(q) ||
        (f.branchCode && f.branchCode.toLowerCase().includes(q)) ||
        (f.branchName && f.branchName.toLowerCase().includes(q))
      );
    })
  );

  let financeTotalIn = $derived(
    filteredFinanceAudits.filter((f) => f.type === "IN").reduce((sum, f) => sum + f.amount, 0)
  );
  let financeTotalOut = $derived(
    filteredFinanceAudits.filter((f) => f.type === "OUT").reduce((sum, f) => sum + f.amount, 0)
  );
  let financeNet = $derived(financeTotalIn - financeTotalOut);
  let unverifiedFinanceCount = $derived(
    periodFinanceAudits.filter((f) => f.auditStatus !== "VERIFIED").length
  );
  let anomalyFinanceCount = $derived(
    periodFinanceAudits.filter((f) => f.auditStatus === "ANOMALY").length
  );

  function handleArchiveFinding(id: string, note?: string) {
    archivedFindingIds.add(id);
    if (note && note.trim()) findingAuditNotes[id] = note.trim();
    archivedFindingIds = new Set(archivedFindingIds);
    saveAuditPersistence();
    if (selectedFraudCase?.id === id) {
      isFraudModalOpen = false;
    }
    alertStore.toast("Temuan ditandai selesai & dipindahkan ke arsip.", "success", "Arsip Audit");
  }

  function handleRestoreFinding(id: string) {
    archivedFindingIds.delete(id);
    archivedFindingIds = new Set(archivedFindingIds);
    saveAuditPersistence();
    alertStore.toast("Temuan dipulihkan ke daftar audit aktif.", "info", "Pulihkan Temuan");
  }

  async function handleBulkArchiveFiltered() {
    const targets = filteredFraudCases;
    if (targets.length === 0) return;
    const confirmed = await alertStore.confirm({
      title: "Arsipkan Temuan Terfilter?",
      message: `Sebanyak ${targets.length} temuan pada periode & filter saat ini akan ditandai selesai dan dipindahkan ke arsip. Anda tetap dapat melihat atau memulihkannya kapan saja lewat tombol Arsip.`,
      confirmText: `Arsipkan (${targets.length})`,
      cancelText: "Batal"
    });
    if (!confirmed) return;
    for (const c of targets) {
      archivedFindingIds.add(c.id);
      if (!findingAuditNotes[c.id]) {
        findingAuditNotes[c.id] = "Diarsipkan massal (rekonsiliasi / periode testing).";
      }
    }
    archivedFindingIds = new Set(archivedFindingIds);
    saveAuditPersistence();
    alertStore.toast(`${targets.length} temuan berhasil diarsipkan.`, "success", "Arsip Massal");
  }

  function openFinanceDetail(row: FinanceAuditRow) {
    selectedFinanceAudit = row;
    isFinanceModalOpen = true;
  }

  function handleVerifyFinanceAudit(id: string, note?: string) {
    verifiedFinanceIds.add(id);
    if (note) financeAuditNotes[id] = note;
    verifiedFinanceIds = new Set(verifiedFinanceIds);
    saveAuditPersistence();
    financeAudits = financeAudits.map((f) => {
      if (f.id === id) {
        return {
          ...f,
          auditStatus: "VERIFIED",
          auditReason: note || "Telah diverifikasi dan disetujui auditor."
        };
      }
      return f;
    });
    if (selectedFinanceAudit && selectedFinanceAudit.id === id) {
      selectedFinanceAudit = {
        ...selectedFinanceAudit,
        auditStatus: "VERIFIED",
        auditReason: note || "Telah diverifikasi dan disetujui auditor."
      };
    }
    alertStore.toast("Transaksi kas berhasil diverifikasi oleh auditor.", "success", "Verifikasi Keuangan");
  }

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
    subtitle="Pencocokan mutasi stok, rekonsiliasi kasir, dan deteksi anomali & indikasi fraud"
  >
    {#snippet actions()}
      <div class="flex items-center gap-2.5">
        {#if authStore.canSelectBranch}
          <div class="w-56">
            <Select
              value={selectedBranchId}
              onchange={(val) => {
                selectedBranchId = val;
                const br = branches.find((b) => b.id === val);
                authStore.setPreferredBranch(val, br?.name);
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

  <!-- FILTER PERIODE TANGGAL & ARSIP -->
  <div class="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-xs font-bold text-slate-600 flex items-center gap-1.5 mr-1">
        <Clock class="w-3.5 h-3.5 text-brand-blue" />
        <span>Periode:</span>
      </span>
      {#each [
        { key: "ALL", label: "Semua" },
        { key: "TODAY", label: "Hari Ini" },
        { key: "7D", label: "7 Hari" },
        { key: "30D", label: "30 Hari" }
      ] as preset}
        <button
          type="button"
          onclick={() => applyDatePreset(preset.key as "ALL" | "TODAY" | "7D" | "30D")}
          class="px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer {datePreset === preset.key ? 'bg-[#2b5394] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
        >
          {preset.label}
        </button>
      {/each}

      <div class="flex items-center gap-1.5 ml-1">
        <input
          type="date"
          bind:value={startDate}
          onchange={() => (datePreset = "CUSTOM")}
          class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-slate-50 focus:outline-none focus:border-brand-blue"
          aria-label="Tanggal mulai audit"
        />
        <span class="text-xs text-slate-400">s/d</span>
        <input
          type="date"
          bind:value={endDate}
          onchange={() => (datePreset = "CUSTOM")}
          class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-slate-50 focus:outline-none focus:border-brand-blue"
          aria-label="Tanggal akhir audit"
        />
      </div>
    </div>

    <div class="flex items-center gap-2">
      <button
        type="button"
        onclick={() => {
          showArchivedFindings = !showArchivedFindings;
          if (activeTab !== "FRAUD") activeTab = "FRAUD";
        }}
        class="px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 {showArchivedFindings ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        <CheckCircle2 class="w-3.5 h-3.5 {showArchivedFindings ? 'text-emerald-600' : 'text-slate-400'}" />
        <span>{showArchivedFindings ? `Temuan Aktif (${activeFraudCases.length})` : `Arsip (${archivedFraudCases.length})`}</span>
      </button>

      {#if activeTab === "FRAUD" && !showArchivedFindings && filteredFraudCases.length > 0}
        <button
          type="button"
          onclick={handleBulkArchiveFiltered}
          class="px-3 py-1.5 rounded-lg bg-[#2b5394] hover:bg-[#3f639b] text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
        >
          <CheckCircle2 class="w-3.5 h-3.5" />
          <span>Arsipkan ({filteredFraudCases.length})</span>
        </button>
      {/if}
    </div>
  </div>

  <!-- 2. HASIL AKHIR (RINGKAS & HUMANIS - JANGAN OVERTEXT) -->
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <!-- Card 1: Selisih Kas Kasir -->
    <div class="p-4 rounded-2xl border {totalCashDiscrepancy < 0 ? 'bg-rose-50/40 border-rose-200' : totalCashDiscrepancy > 0 ? 'bg-amber-50/40 border-amber-200' : 'bg-emerald-50/40 border-emerald-200'} flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-600">Selisih Kas Laci</span>
        <div class="p-1.5 rounded-lg {totalCashDiscrepancy < 0 ? 'bg-rose-100 text-rose-700' : totalCashDiscrepancy > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}">
          <RupiahSign class="w-4 h-4" />
        </div>
      </div>
      <div class="mt-2">
        <div class="text-2xl font-black font-mono tracking-tight {totalCashDiscrepancy < 0 ? 'text-rose-700' : totalCashDiscrepancy > 0 ? 'text-amber-700' : 'text-emerald-700'}">
          {totalCashDiscrepancy === 0 ? "0 (Pas)" : `${totalCashDiscrepancy > 0 ? '+' : ''}${formatRupiah(totalCashDiscrepancy, false)}`}
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5">
          {totalCashDiscrepancy < 0 ? 'Kas fisik laci tekor dari sistem' : totalCashDiscrepancy > 0 ? 'Uang fisik laci surplus' : 'Kas laci seimbang klop'}
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
        <span class="text-slate-500 font-medium">Status Rekonsiliasi</span>
        <span class="font-bold {totalCashDiscrepancy < 0 ? 'text-rose-600' : totalCashDiscrepancy > 0 ? 'text-amber-600' : 'text-emerald-600'}">
          {totalCashDiscrepancy < 0 ? 'Ada Tekor Kasir' : totalCashDiscrepancy > 0 ? 'Surplus Laci' : 'Seimbang'}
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
            Semua {operationalStockAudits.length} item fisik sesuai sistem
          {/if}
          {#if systemCorrectionStockCount > 0}
            <span class="block text-[10px] text-slate-400 mt-0.5">{systemCorrectionStockCount} koreksi sistem migrasi dipisahkan</span>
          {/if}
        </div>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
        <span class="text-slate-500 font-medium">Nilai Penyesuaian HPP</span>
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
          {activeFraudCases.length} Temuan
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
    <div class="p-4 rounded-2xl border {periodStockAudits.length + periodShiftAudits.length === 0 ? 'bg-slate-50/40 border-slate-200' : totalAuditAccuracyPercent >= 80 ? 'bg-blue-50/40 border-blue-200' : totalAuditAccuracyPercent >= 50 ? 'bg-amber-50/40 border-amber-200' : 'bg-rose-50/40 border-rose-200'} flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-600">Akurasi Pembukuan</span>
        <div class="p-1.5 rounded-lg {auditIntegrityStatus.bgBadgeClass}">
          <CheckCircle2 class="w-4 h-4" />
        </div>
      </div>
      <div class="mt-2">
        <div class="text-2xl font-black font-mono tracking-tight {auditIntegrityStatus.colorClass}">
          {periodStockAudits.length + periodShiftAudits.length === 0 ? "-" : `${totalAuditAccuracyPercent}%`}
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
        <span>Temuan & Audit</span>
        {#if activeFraudCases.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-700 font-bold">{activeFraudCases.length}</span>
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
        <CircleRupiahSign class="w-4 h-4" />
        <span>Rekonsiliasi</span>
        {#if totalCashDiscrepancy !== 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-rose-100 text-rose-700 font-bold">selisih</span>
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
        <span>Stok Opname</span>
        {#if totalDiscrepantItemsCount > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-rose-100 text-rose-700 font-bold">
            {totalDiscrepantItemsCount} 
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
        <span>Log Kasir</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700 font-bold">{periodVoidItems.length}</span>
      </div>
      {#if activeTab === "VOID"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => {
        activeTab = "FINANCE";
        searchQuery = "";
      }}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {activeTab === 'FINANCE' ? 'text-teal-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <Receipt class="w-4 h-4" />
        <span>Keuangan</span>
        {#if unverifiedFinanceCount > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-700 font-bold">
            {unverifiedFinanceCount} 
          </span>
        {:else if financeAudits.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-700 font-bold">
            Klop
          </span>
        {/if}
      </div>
      {#if activeTab === "FINANCE"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-teal-600 rounded-full"></div>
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
              <div class="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onclick={() => openFraudDetail(c)}
                  class="px-2.5 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                >
                  <Eye class="w-3.5 h-3.5" />
                  <span>Alur</span>
                </button>
                {#if showArchivedFindings}
                  <button
                    type="button"
                    onclick={() => handleRestoreFinding(c.id)}
                    class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                    title="Pulihkan ke daftar aktif"
                  >
                    <RotateCcw class="w-3.5 h-3.5" />
                    <span>Pulihkan</span>
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={() => handleArchiveFinding(c.id)}
                    class="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                    title="Tandai selesai / arsipkan"
                  >
                    <CheckCircle2 class="w-3.5 h-3.5" />
                    <span>Selesai</span>
                  </button>
                {/if}
              </div>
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
      emptyIcon={RupiahSign}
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
                {#if s.branchCode && s.branchCode !== "-"}
                  <span class="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200/70 text-[10px]" title={s.branchName}>{s.branchCode}</span>
                {/if}
                <span class="text-slate-500">Shift #{s.shiftNumber}</span>
              </div>
              <div class="text-[11px] text-slate-800 flex items-center gap-1.5 mt-0.5 font-medium">
                <User class="w-3.5 h-3.5 text-brand-blue shrink-0" />
                <span class="font-semibold text-brand-blue">{s.cashierName}</span>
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
        Penyesuaian Minus ({operationalStockAudits.filter((s) => s.differenceQty < 0).length})
      </button>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "SURPLUS")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'SURPLUS' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        Surplus / Lebih ({operationalStockAudits.filter((s) => s.differenceQty > 0).length})
      </button>
      <button
        type="button"
        onclick={() => (stockFilterStatus = "MATCHED")}
        class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'MATCHED' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}"
      >
        Sesuai / Klop ({totalMatchedItemsCount})
      </button>
      {#if systemCorrectionStockCount > 0}
        <button
          type="button"
          onclick={() => (stockFilterStatus = "SYSTEM")}
          class="px-3 py-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 {stockFilterStatus === 'SYSTEM' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-blue-700 hover:bg-blue-50'}"
        >
          Koreksi Sistem ({systemCorrectionStockCount})
        </button>
      {/if}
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
              {:else if st.status === "KOREKSI_SISTEM"}
                <Badge type="INFO" label="KOREKSI SISTEM" />
              {:else if st.status === "DEFISIT"}
                <Badge type="DANGER" label="PENYESUAIAN MINUS" />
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

  <!-- 6. KONTEN TAB: 5. AUDIT KEUANGAN & BUKU KAS -->
  {#if activeTab === "FINANCE"}
    <div class="space-y-4">
      <!-- Finance Mini Metrics Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div class="p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span class="text-[11px] font-semibold text-slate-500 block">Total Kas Masuk (IN)</span>
            <span class="text-base font-bold font-mono text-emerald-700">+{formatRupiah(financeTotalIn)}</span>
          </div>
          <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <ArrowDownLeft class="w-4 h-4" />
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span class="text-[11px] font-semibold text-slate-500 block">Total Kas Keluar (OUT)</span>
            <span class="text-base font-bold font-mono text-rose-600">-{formatRupiah(financeTotalOut)}</span>
          </div>
          <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <ArrowUpRight class="w-4 h-4" />
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span class="text-[11px] font-semibold text-slate-500 block">Kas Bersih (Net)</span>
            <span class="text-base font-bold font-mono {financeNet >= 0 ? 'text-teal-700' : 'text-rose-700'}">{formatRupiah(financeNet)}</span>
          </div>
          <div class="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
            <Wallet class="w-4 h-4" />
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span class="text-[11px] font-semibold text-slate-500 block">Temuan & Perlu Review</span>
            <div class="flex items-center gap-1.5 mt-0.5">
              <span class="text-base font-bold font-mono {unverifiedFinanceCount > 0 ? 'text-amber-700' : 'text-emerald-700'}">{unverifiedFinanceCount}</span>
              <span class="text-[11px] text-slate-400">Transaksi</span>
            </div>
          </div>
          <div class="w-8 h-8 rounded-lg {unverifiedFinanceCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'} flex items-center justify-center">
            <AlertCircle class="w-4 h-4" />
          </div>
        </div>
      </div>

      <!-- Filter Controls Bar -->
      <div class="bg-white p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-bold text-slate-600 flex items-center gap-1 mr-1">
            <Filter class="w-3.5 h-3.5 text-teal-600" />
            <span>Filter:</span>
          </span>

          <!-- Akun Kas -->
          <Select
            bind:value={financeAccountFilter}
            options={[
              { value: "ALL", label: "Semua Akun Kas" },
              { value: "KAS_LACI", label: "Kas Laci Kasir" },
              { value: "KAS_BRANKAS", label: "Kas Brankas" },
              { value: "BANK_TRANSFER", label: "Bank / Transfer" },
            ]}
          />

          <!-- Tipe Mutasi -->
          <Select
            bind:value={financeTypeFilter}
            options={[
              { value: "ALL", label: "Semua Tipe (IN & OUT)" },
              { value: "IN", label: "Kas Masuk (IN)" },
              { value: "OUT", label: "Kas Keluar (OUT)" },
            ]}
          />

          <!-- Status Audit -->
          <Select
            bind:value={financeStatusFilter}
            options={[
              { value: "ALL", label: "Semua Status Audit" },
              { value: "ANOMALY", label: "Anomali (Tanpa Bukti Dokumen)" },
              { value: "NEED_REVIEW", label: "Perlu Review / Nominal Besar" },
              { value: "VERIFIED", label: "Terverifikasi Bersih" },
            ]}
          />
        </div>

        {#if financeAccountFilter !== "ALL" || financeTypeFilter !== "ALL" || financeStatusFilter !== "ALL"}
          <button
            type="button"
            onclick={() => {
              financeAccountFilter = "ALL";
              financeTypeFilter = "ALL";
              financeStatusFilter = "ALL";
            }}
            class="text-[11px] font-bold text-teal-700 hover:text-teal-900 underline cursor-pointer"
          >
            Reset Filter
          </button>
        {/if}
      </div>

      <!-- Data Table -->
      <DataTable
        title="Audit Arus Kas & Pengeluaran Beban"
        subtitle="Verifikasi mutasi buku kas, pengeluaran operasional (BOP), pelunasan PBF, dan bukti nota fisik"
        searchPlaceholder="Cari keterangan, kategori, nomor referensi nota, operator..."
        bind:searchValue={searchQuery}
        totalCount={filteredFinanceAudits.length}
        currentPage={1}
        totalPages={1}
        pageSize={20}
        onPageChange={() => {}}
        onSearchChange={() => {}}
        isLoading={isLoading}
        emptyText={searchQuery ? `Tidak ada mutasi keuangan yang cocok dengan "${searchQuery}".` : "Belum ada catatan mutasi buku kas tercatat."}
        emptyIcon={Receipt}
      >
        {#snippet header()}
          <th class="py-3 px-4 text-left">Waktu & Cabang</th>
          <th class="py-3 px-4 text-left">Akun & Dokumen</th>
          <th class="py-3 px-4 text-left">Kategori & Keterangan</th>
          <th class="py-3 px-4 text-right">Nominal</th>
          <th class="py-3 px-4 text-left">User</th>
          <th class="py-3 px-4 text-center">Status Audit</th>
          <th class="py-3 px-4 text-center">Aksi</th>
        {/snippet}

        {#snippet rows()}
          {#each filteredFinanceAudits as f}
            <tr class="hover:bg-slate-50/60 transition-colors">
              <td class="py-3 px-4">
                <div class="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  {#if f.branchCode && f.branchCode !== "-"}
                    <span class="font-mono font-bold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200 text-[10px]" title={f.branchName}>{f.branchCode}</span>
                  {/if}
                  <span>{f.branchName}</span>
                </div>
                <div class="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                  <Clock class="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{f.timeFormatted}</span>
                </div>
              </td>

              <td class="py-3 px-4">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold {f.account.includes('BRANKAS') ? 'bg-purple-100 text-purple-800' : f.account.includes('BANK') || f.account.includes('TRANSFER') ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}">
                    {f.accountLabel}
                  </span>
                </div>
                <div class="font-mono text-[11px] font-bold text-slate-800 mt-1 flex items-center gap-1">
                  <FileText class="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{f.refNumber}</span>
                </div>
              </td>

              <td class="py-3 px-4 max-w-[260px]">
                <div class="font-bold text-slate-900 text-xs">{f.category}</div>
                <div class="text-[11px] text-slate-600 truncate mt-0.5" title={f.description}>
                  {f.description}
                </div>
              </td>

              <td class="py-3 px-4 text-right font-mono text-xs font-black {f.type === 'IN' ? 'text-emerald-700' : 'text-rose-600'}">
                {f.type === 'IN' ? '+' : '-'}{formatRupiah(f.amount)}
              </td>

              <td class="py-3 px-4">
                <div class="font-semibold text-slate-800 text-xs flex items-center gap-1">
                  <User class="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{f.operator}</span>
                </div>
              </td>

              <td class="py-3 px-4 text-center">
                {#if f.auditStatus === "VERIFIED"}
                  <Badge type="SUCCESS" label="TERVERIFIKASI" />
                {:else if f.auditStatus === "NEED_REVIEW"}
                  <Badge type="WARNING" label="PERLU REVIEW" />
                {:else}
                  <Badge type="DANGER" label="TANPA NOTA" />
                {/if}
              </td>

              <td class="py-3 px-4 text-center">
                <button
                  type="button"
                  onclick={() => openFinanceDetail(f)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                  title="Periksa bukti & verifikasi audit"
                >
                  <Eye class="w-3.5 h-3.5" />
                </button>
              </td>
            </tr>
          {/each}
        {/snippet}
      </DataTable>
    </div>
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
      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
        {#if selectedFraudCase.referenceDoc || selectedFraudCase.invoiceRef}
          <div class="font-mono text-[11px] text-slate-500">Ref: {selectedFraudCase.referenceDoc || selectedFraudCase.invoiceRef}</div>
        {:else}
          <div></div>
        {/if}
        <div class="flex items-center gap-2">
          {#if archivedFindingIds.has(selectedFraudCase.id)}
            <button
              type="button"
              onclick={() => {
                handleRestoreFinding(selectedFraudCase!.id);
                isFraudModalOpen = false;
              }}
              class="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs hover:bg-slate-100 transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              <span>Pulihkan ke Aktif</span>
            </button>
          {:else}
            <button
              type="button"
              onclick={() => handleArchiveFinding(selectedFraudCase!.id)}
              class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Tandai Selesai / Arsipkan</span>
            </button>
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
            <RupiahSign class="w-5 h-5" />
          </div>
          <div>
            <h3 class="font-bold text-slate-900 text-sm">Rincian Rekonsiliasi Kas Laci</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">Shift #{selectedShiftAudit.shiftNumber} &bull; {selectedShiftAudit.branchName}</p>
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

<!-- MODAL DETAIL AUDIT KEUANGAN -->
{#if isFinanceModalOpen && selectedFinanceAudit}
  <div
    use:portal
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
    onclick={(e) => {
      if (e.target === e.currentTarget) isFinanceModalOpen = false;
    }}
    onkeydown={(e) => {
      if (e.key === "Escape") isFinanceModalOpen = false;
    }}
    role="dialog"
    tabindex="-1"
  >
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
      <!-- Modal Header -->
      <div class="p-4 bg-teal-50/80 border-b border-teal-100 flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center">
            <Receipt class="w-4 h-4" />
          </div>
          <div>
            <h3 class="font-bold text-slate-900 text-sm">Pemeriksaan Audit Keuangan</h3>
            <p class="text-[11px] text-teal-800 font-medium">Verifikasi keabsahan dokumen bukti kas apotek</p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (isFinanceModalOpen = false)}
          class="p-1 rounded-lg text-slate-400 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Modal Body -->
      <div class="p-5 space-y-4 overflow-y-auto">
        <!-- 1. Nominal & Tipe Banner -->
        <div class="p-4 rounded-xl {selectedFinanceAudit.type === 'IN' ? 'bg-emerald-50 border border-emerald-200' : 'bg-rose-50 border border-rose-200'} flex items-center justify-between">
          <div>
            <span class="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              {selectedFinanceAudit.type === 'IN' ? 'Kas Masuk (Penerimaan)' : 'Kas Keluar (Pengeluaran)'}
            </span>
            <div class="text-xl font-black font-mono mt-0.5 {selectedFinanceAudit.type === 'IN' ? 'text-emerald-700' : 'text-rose-600'}">
              {selectedFinanceAudit.type === 'IN' ? '+' : '-'}{formatRupiah(selectedFinanceAudit.amount)}
            </div>
          </div>
          <div class="text-right">
            <span class="px-2 py-0.5 rounded text-[10px] font-bold {selectedFinanceAudit.account.includes('BRANKAS') ? 'bg-purple-100 text-purple-800' : selectedFinanceAudit.account.includes('BANK') ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-800'}">
              {selectedFinanceAudit.accountLabel}
            </span>
            <div class="text-[11px] text-slate-500 font-medium mt-1">{selectedFinanceAudit.branchName}</div>
          </div>
        </div>

        <!-- 2. Rincian Dokumen & Transaksi -->
        <div class="space-y-2 text-xs border border-slate-200/80 rounded-xl p-3.5 bg-slate-50/50">
          <div class="flex items-center justify-between pb-2 border-b border-slate-200/60">
            <span class="text-slate-500 font-medium">No. Referensi / Bukti:</span>
            <span class="font-mono font-bold text-slate-900">{selectedFinanceAudit.refNumber}</span>
          </div>
          <div class="flex items-center justify-between pb-2 border-b border-slate-200/60">
            <span class="text-slate-500 font-medium">Kategori Biaya:</span>
            <span class="font-bold text-slate-900">{selectedFinanceAudit.category}</span>
          </div>
          <div class="flex items-center justify-between pb-2 border-b border-slate-200/60">
            <span class="text-slate-500 font-medium">Waktu Transaksi:</span>
            <span class="font-mono text-slate-800">{selectedFinanceAudit.timeFormatted}</span>
          </div>
          <div class="flex items-center justify-between pb-2 border-b border-slate-200/60">
            <span class="text-slate-500 font-medium">Penanggung Jawab:</span>
            <span class="font-semibold text-slate-900">{selectedFinanceAudit.operator}</span>
          </div>
          <div class="pt-1">
            <span class="text-slate-500 font-medium block mb-0.5">Keterangan / Keperluan:</span>
            <p class="text-slate-800 font-medium italic bg-white p-2.5 rounded-lg border border-slate-200/70">
              "{selectedFinanceAudit.description}"
            </p>
          </div>
        </div>

        <!-- 3. Analisis Hasil Audit Sistem -->
        <div class="p-3.5 rounded-xl {selectedFinanceAudit.auditStatus === 'VERIFIED' ? 'bg-emerald-50 border border-emerald-200 text-emerald-950' : selectedFinanceAudit.auditStatus === 'NEED_REVIEW' ? 'bg-amber-50 border border-amber-200 text-amber-950' : 'bg-rose-50 border border-rose-200 text-rose-950'}">
          <div class="flex items-center gap-1.5 font-bold text-xs mb-1">
            {#if selectedFinanceAudit.auditStatus === "VERIFIED"}
              <CheckCircle2 class="w-4 h-4 text-emerald-600" />
              <span>Status Audit: Terverifikasi & Sesuai</span>
            {:else if selectedFinanceAudit.auditStatus === "NEED_REVIEW"}
              <AlertTriangle class="w-4 h-4 text-amber-600" />
              <span>Status Audit: Perlu Review Dokumen</span>
            {:else}
              <AlertTriangle class="w-4 h-4 text-rose-600" />
              <span>Status Audit: Anomali (Bukti Tidak Lengkap)</span>
            {/if}
          </div>
          <p class="text-[11px] opacity-90 leading-relaxed">
            {selectedFinanceAudit.auditReason}
          </p>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
        <div class="font-mono text-[10px] text-slate-400">
          ID: {selectedFinanceAudit.id.slice(0, 16)}...
        </div>
        <div class="flex items-center gap-2">
          {#if selectedFinanceAudit.auditStatus !== "VERIFIED"}
            <button
              type="button"
              onclick={() => {
                if (selectedFinanceAudit) {
                  handleVerifyFinanceAudit(selectedFinanceAudit.id, "Disetujui secara manual oleh auditor.");
                }
              }}
              class="px-3.5 py-2 rounded-xl bg-teal-700 text-white font-bold text-xs hover:bg-teal-800 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Verifikasi & Setujui</span>
            </button>
          {/if}
          <button
            type="button"
            onclick={() => (isFinanceModalOpen = false)}
            class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
