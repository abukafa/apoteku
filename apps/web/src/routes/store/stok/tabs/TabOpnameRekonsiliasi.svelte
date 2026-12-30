<script lang="ts">
  import {
    Clock,
    CheckCircle2,
    ScanBarcode,
    RotateCcw,
    TrendingDown,
    TrendingUp,
    Check,
    ClipboardCheck
  } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import { formatRupiah } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { OpnameAdjustmentRecord, OpnameDiscrepancySummary } from "../types";
  import { getReasonLabel } from "../utils";
  import OpnamePendingReviews from "../components/OpnamePendingReviews.svelte";

  let {
    opnameHistory = [],
    pendingOpnameDocs = [],
    opnameSummary = {
      totalChecked: 0,
      discrepancyCount: 0,
      lossCount: 0,
      gainCount: 0,
      matchCount: 0,
      totalLossValue: 0,
      totalGainValue: 0,
      netValueDiff: 0
    },
    canPerformOpname = true,
    onOpenQrModal,
    onReloadOpname,
    onOpnameCommitted
  }: {
    opnameHistory: OpnameAdjustmentRecord[];
    pendingOpnameDocs: any[];
    opnameSummary: OpnameDiscrepancySummary;
    canPerformOpname?: boolean;
    onOpenQrModal: () => void;
    onReloadOpname: () => Promise<void>;
    onOpnameCommitted: () => Promise<void>;
  } = $props();

  const PAGE_SIZE = 25;
  let opnameSubTab = $state<"pending" | "committed">("pending");
  let opnamePage = $state(1);
  let opnameSearchQuery = $state("");
  let opnameDiffFilter = $state<"ALL" | "DIFF_ONLY" | "LOSS" | "GAIN" | "MATCH">("DIFF_ONLY");
  let isApprovingOpname = $state(false);

  let filteredOpnameHistory = $derived(
    opnameHistory.filter((item) => {
      const q = opnameSearchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        item.productName.toLowerCase().includes(q) ||
        item.docNumber.toLowerCase().includes(q) ||
        item.batchNumber.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q);

      const matchDiff =
        opnameDiffFilter === "ALL"
          ? true
          : opnameDiffFilter === "DIFF_ONLY"
            ? item.differenceQty !== 0
            : opnameDiffFilter === "LOSS"
              ? item.differenceQty < 0
              : opnameDiffFilter === "GAIN"
                ? item.differenceQty > 0
                : item.differenceQty === 0;

      return matchSearch && matchDiff;
    })
  );

  let opnameSortKey = $state<string>("date");
  let opnameSortDirection = $state<SortDirection>("desc");

  function handleOpnameSort(state: SortState) {
    opnameSortKey = state.key;
    opnameSortDirection = state.direction;
    opnamePage = 1;
  }

  let sortedOpnameHistory = $derived.by(() => {
    if (!opnameSortKey || !opnameSortDirection) return filteredOpnameHistory;
    const copy = [...filteredOpnameHistory];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" | "date" = "string";

      switch (opnameSortKey) {
        case "docNumber":
          valA = a.docNumber;
          valB = b.docNumber;
          break;
        case "productName":
          valA = a.productName;
          valB = b.productName;
          break;
        case "date":
          valA = a.date;
          valB = b.date;
          type = "date";
          break;
        case "systemQty":
          valA = Number(a.systemQty || 0);
          valB = Number(b.systemQty || 0);
          type = "number";
          break;
        case "actualQty":
          valA = Number(a.actualQty || 0);
          valB = Number(b.actualQty || 0);
          type = "number";
          break;
        case "differenceQty":
          valA = Number(a.differenceQty || 0);
          valB = Number(b.differenceQty || 0);
          type = "number";
          break;
        case "valueDifference":
          valA = Number(a.valueDifference || 0);
          valB = Number(b.valueDifference || 0);
          type = "number";
          break;
        case "operator":
          valA = a.operator;
          valB = b.operator;
          break;
        default:
          valA = (a as any)[opnameSortKey];
          valB = (b as any)[opnameSortKey];
      }
      return compareTableValues(valA, valB, opnameSortDirection, type);
    });
  });

  let opnameTotalPages = $derived(Math.max(1, Math.ceil(sortedOpnameHistory.length / PAGE_SIZE)));
  let paginatedOpnameHistory = $derived(
    sortedOpnameHistory.slice((opnamePage - 1) * PAGE_SIZE, opnamePage * PAGE_SIZE)
  );

  async function handleApproveOpname(docId: string, docNumber: string) {
    if (!canPerformOpname) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang untuk menyetujui hasil stok opname.");
      return;
    }
    const confirmed = await alertStore.confirm({
      type: "warning",
      title: `Setujui Hasil SO ${docNumber}?`,
      message: "Stok sistem akan disinkronkan menggunakan rumus Delta Adjustment berdasarkan selisih hasil pencacahan fisik.",
      confirmText: "Ya, Setujui & Terapkan",
      cancelText: "Batal"
    });
    if (!confirmed) {
      return;
    }
    isApprovingOpname = true;
    try {
      const res = await api.inventory.approveOpname(docId);
      if (res?.success) {
        alertStore.success("SO Kilat Disetujui", res.message || `SO Kilat ${docNumber} berhasil disetujui.`);
        await onOpnameCommitted();
      } else {
        alertStore.danger("Gagal Menyetujui", res?.error || "Gagal menyetujui SO Kilat.");
      }
    } catch (e: any) {
      alertStore.danger("Terjadi Kesalahan", e.message);
    } finally {
      isApprovingOpname = false;
    }
  }

  async function handleRejectOpname(docId: string, docNumber: string) {
    const reason = await alertStore.prompt({
      type: "danger",
      title: `Tolak / Batalkan SO ${docNumber}`,
      message: "Dokumen pencacahan ini akan dibatalkan dan tidak akan memengaruhi saldo stok sistem.",
      inputLabel: "Alasan Penolakan / Pembatalan",
      inputPlaceholder: "Contoh: Salah hitung / salah scan kemasan",
      defaultValue: "Salah hitung / salah scan kemasan",
      required: true,
      confirmText: "Ya, Batalkan SO",
      cancelText: "Batal"
    });
    if (reason === null) return;
    try {
      const res = await api.inventory.rejectOpname(docId, reason);
      if (res?.success) {
        alertStore.info("SO Dibatalkan", `Pemeriksaan ${docNumber} telah dibatalkan.`);
        await onReloadOpname();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal membatalkan SO.");
      }
    } catch (e: any) {
      alertStore.danger("Terjadi Kesalahan", e.message);
    }
  }

  async function handleRecountOpname(docId: string, docNumber: string) {
    const notes = await alertStore.prompt({
      type: "warning",
      title: `Minta Hitung Ulang (${docNumber})`,
      message: "Status dokumen akan ditandai sebagai perlu hitung ulang agar petugas lapangan mengecek kembali fisik obat di rak.",
      inputLabel: "Catatan Instruksi untuk Petugas Lapangan",
      inputPlaceholder: "Contoh: Tolong cek ulang rak fisik",
      defaultValue: "Tolong cek ulang rak fisik",
      required: true,
      confirmText: "Kirim Instruksi",
      cancelText: "Batal"
    });
    if (notes === null) return;
    try {
      const res = await api.inventory.recountOpname(docId, notes);
      if (res?.success) {
        alertStore.warning("Permintaan Hitung Ulang", `Permintaan hitung ulang ${docNumber} telah dicatat.`);
        await onReloadOpname();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal mengajukan hitung ulang.");
      }
    } catch (e: any) {
      alertStore.danger("Terjadi Kesalahan", e.message);
    }
  }

  function handleEscalateToAudit(item: any, doc: any) {
    alertStore.warning(
      "Eskalasi ke Investigasi Audit",
      `Temuan selisih ${item.productName} (${item.differenceQty > 0 ? '+' : ''}${item.differenceQty} ${item.unit}) telah dieskalasikan ke Tab Matriks Temuan Audit untuk investigasi APA/Auditor.`
    );
  }
</script>

<div class="space-y-4">
  <!-- SUB-TAB SWITCHER -->
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-100 shadow-xs">
    <div class="flex items-center gap-2 p-1 bg-slate-100/90 rounded-xl border border-slate-200/80 text-xs font-bold">
      <button
        type="button"
        onclick={() => (opnameSubTab = "pending")}
        class="px-3.5 py-1.5 rounded-lg flex items-center gap-2 transition-all cursor-pointer {opnameSubTab === 'pending' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}"
      >
        <Clock class="w-4 h-4 text-amber-500" />
        <span>Stok Opname</span>
        {#if pendingOpnameDocs.length > 0}
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-white font-black animate-pulse">
            {pendingOpnameDocs.length}
          </span>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (opnameSubTab = "committed")}
        class="px-3.5 py-1.5 rounded-lg flex items-center gap-2 transition-all cursor-pointer {opnameSubTab === 'committed' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}"
      >
        <CheckCircle2 class="w-4 h-4 text-emerald-600" />
        <span>Penyesuaian</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-700">
          {opnameHistory.length}
        </span>
      </button>
    </div>

    <div class="hidden md:flex items-center gap-2">
      <button
        type="button"
        onclick={onOpenQrModal}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold transition-all cursor-pointer shadow-xs"
      >
        <ScanBarcode class="w-3.5 h-3.5 text-teal-600" />
        <span>Buka Opname (HP)</span>
      </button>
      <button
        type="button"
        onclick={onReloadOpname}
        class="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
        title="Refresh Data Opname"
      >
        <RotateCcw class="w-4 h-4" />
      </button>
    </div>
  </div>

  {#if opnameSubTab === "pending"}
    <OpnamePendingReviews
      {pendingOpnameDocs}
      {isApprovingOpname}
      onApproveOpname={handleApproveOpname}
      onRecountOpname={handleRecountOpname}
      onRejectOpname={handleRejectOpname}
      onEscalateToAudit={handleEscalateToAudit}
      {onOpenQrModal}
    />
  {:else}
    <!-- SUB-TAB 2: RIWAYAT PENYESUAIAN (COMMITTED) -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="bg-white rounded-2xl border border-red-100 p-4 flex items-center justify-between shadow-xs">
        <div>
          <span class="text-[11px] font-bold text-slate-400 uppercase">Selisih Kurang (Shrinkage / Loss)</span>
          <div class="text-lg font-black text-brand-red-600 mt-0.5">
            {opnameSummary.lossCount} Batch ({formatRupiah(opnameSummary.totalLossValue)})
          </div>
          <span class="text-[11px] text-slate-500">Fisik di rak lebih sedikit dari sistem</span>
        </div>
        <div class="w-10 h-10 rounded-xl bg-red-50 text-brand-red-600 flex items-center justify-center">
          <TrendingDown class="w-5 h-5" />
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-blue-100 p-4 flex items-center justify-between shadow-xs">
        <div>
          <span class="text-[11px] font-bold text-slate-400 uppercase">Selisih Lebih (Surplus / Gain)</span>
          <div class="text-lg font-black text-brand-blue-700 mt-0.5">
            {opnameSummary.gainCount} Batch (+{formatRupiah(opnameSummary.totalGainValue)})
          </div>
          <span class="text-[11px] text-slate-500">Fisik di rak lebih banyak dari sistem</span>
        </div>
        <div class="w-10 h-10 rounded-xl bg-blue-50 text-brand-blue-700 flex items-center justify-center">
          <TrendingUp class="w-5 h-5" />
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-emerald-100 p-4 flex items-center justify-between shadow-xs">
        <div>
          <span class="text-[11px] font-bold text-slate-400 uppercase">Stok Cocok 100% (Terverifikasi)</span>
          <div class="text-lg font-black text-emerald-700 mt-0.5">
            {opnameSummary.matchCount} Batch Cocok
          </div>
          <span class="text-[11px] text-slate-500">Fisik sama persis dengan sistem (Delta = 0)</span>
        </div>
        <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <Check class="w-5 h-5" />
        </div>
      </div>
    </div>

    <!-- Opname Discrepancy Table -->
    <DataTable
      title="Hasil Stok Opname"
      subtitle="Riwayat audit fisik stok dan penyesuaian"
      searchPlaceholder="Cari nama obat, No. Dokumen RJK, atau nomor batch..."
      bind:searchValue={opnameSearchQuery}
      totalCount={sortedOpnameHistory.length}
      currentPage={opnamePage}
      totalPages={opnameTotalPages}
      pageSize={PAGE_SIZE}
      onPageChange={(p) => (opnamePage = p)}
      emptyText="Tidak ada data pemeriksaan stok opname yang sesuai filter."
      emptyIcon={ClipboardCheck}
    >
      {#snippet titleContent()}
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
            <ClipboardCheck class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <span>Hasil Stok Opname</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
                {sortedOpnameHistory.length} Riwayat Opname
              </span>
            </h3>
            <p class="text-[11px] text-slate-500 font-medium">Riwayat audit fisik stok dan penyesuaian</p>
          </div>
        </div>
      {/snippet}

      {#snippet filters()}
        <Select
          bind:value={opnameDiffFilter}
          onchange={() => (opnamePage = 1)}
          size="sm"
          align="right"
          options={[
            { value: "DIFF_ONLY", label: "Hanya yang Selisih" },
            { value: "ALL", label: "Semua Hasil Opname" },
            { value: "LOSS", label: "Selisih Kurang / Hilang (-)" },
            { value: "GAIN", label: "Selisih Lebih (+)" },
            { value: "MATCH", label: "Cocok / Sesuai" }
          ]}
        />
      {/snippet}

      {#snippet header()}
        <SortableTh key="docNumber" label="Dokumen" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
        <SortableTh key="productName" label="Nama Obat" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
        <SortableTh key="systemQty" label="Sebelum" align="right" dataType="number" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
        <SortableTh key="actualQty" label="Sesudah" align="right" dataType="number" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
        <SortableTh key="differenceQty" label="Selisih" align="center" dataType="number" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
        <SortableTh key="valueDifference" label="Dampak" align="right" dataType="currency" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
        <th class="py-3 px-4">Catatan</th>
        <SortableTh key="operator" label="Petugas" align="center" sortKey={opnameSortKey} sortDirection={opnameSortDirection} onsort={handleOpnameSort} />
      {/snippet}

      {#snippet rows()}
        {#each paginatedOpnameHistory as item}
          <tr class="hover:bg-slate-50/70 transition-colors">
            <td class="py-3.5 px-4 whitespace-nowrap">
              <div class="font-mono font-bold text-brand-blue">{item.docNumber}</div>
              <div class="text-[11px] font-mono text-slate-400">{item.date}</div>
            </td>
            <td class="py-3.5 px-4">
              <div class="font-bold text-slate-900">{item.productName}</div>
              <div class="text-[11px] font-mono text-slate-500">
                <strong>{item.batchNumber || "NON-BATCH"}</strong> &bull; ED: {item.expiredDate && item.expiredDate !== "-" ? item.expiredDate : "-"} | {item.sku}
              </div>
            </td>
            <td class="py-3.5 px-4 text-right font-mono font-bold text-slate-500">
              {item.systemQty} {item.unit}
            </td>
            <td class="py-3.5 px-4 text-right font-mono font-black text-slate-900">
              {item.actualQty} {item.unit}
            </td>
            <td class="py-3.5 px-4 text-center">
              {#if item.differenceQty < 0}
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-red-100 text-brand-red-700 font-mono">
                  {item.differenceQty} {item.unit}
                </span>
              {:else if item.differenceQty > 0}
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-blue-100 text-brand-blue-700 font-mono">
                  +{item.differenceQty} {item.unit}
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                  0 (Cocok)
                </span>
              {/if}
            </td>
            <td class="py-3.5 px-4 text-right font-mono">
              <div
                class="font-bold {item.valueDifference < 0
                  ? 'text-brand-red-600'
                  : item.valueDifference > 0
                    ? 'text-brand-blue-700'
                    : 'text-slate-400'}"
              >
                {item.valueDifference > 0 ? `+${formatRupiah(item.valueDifference, false)}` : formatRupiah(item.valueDifference, false)}
              </div>
              <div class="text-[10px] text-slate-400">
                {formatRupiah(item.costPerUnit, false)}/{item.unit}
              </div>
            </td>
            <td class="py-3.5 px-4 max-w-xs">
              <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] uppercase">
                {getReasonLabel(item.reasonType)}
              </span>
              <p class="text-[11px] text-slate-500 mt-1 line-clamp-2">{item.notes}</p>
            </td>
            <td class="py-3.5 px-4 text-center text-slate-600 font-semibold whitespace-nowrap">
              {item.operator}
            </td>
          </tr>
        {/each}
      {/snippet}
    </DataTable>
  {/if}
</div>
