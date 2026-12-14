<script lang="ts">
  import { Package, AlertTriangle, Scale, Info } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { evaluateExpiryStatus } from "@apoteku/core";
  import type { LedgerEntry } from "../types";
  import { getProductTotalStock, getExpiryLevelClasses } from "../utils";

  let {
    products = [],
    ledgerEntries = [],
    selectedProductIdForCard = $bindable(""),
    selectedBranchId = "1",
    canAdjust = false,
    normalizedExpiryDays = 90,
    onOpenOpname
  }: {
    products: any[];
    ledgerEntries: LedgerEntry[];
    selectedProductIdForCard: string;
    selectedBranchId: string;
    canAdjust?: boolean;
    normalizedExpiryDays?: number;
    onOpenOpname: (productId?: string) => void;
  } = $props();

  let selectedLedgerTypeFilter = $state("ALL");

  let selectedProductForCard = $derived(
    products.find((p) => p.id === selectedProductIdForCard) || products[0]
  );

  let curStock = $derived(getProductTotalStock(selectedProductForCard));

  let productLedgerEntries = $derived.by(() => {
    const prod = selectedProductForCard;
    if (!prod) return [];

    const forProd = ledgerEntries
      .filter(
        (e) =>
          e.productId === prod.id &&
          (!selectedBranchId || selectedBranchId === "ALL" || !e.branchId || e.branchId === selectedBranchId)
      )
      .sort((a, b) => new Date(a.rawDate || a.date).getTime() - new Date(b.rawDate || b.date).getTime());

    let running = 0;
    const computed = forProd.map((e) => {
      running += Number(e.qtyIn) - Number(e.qtyOut);
      return {
        ...e,
        balance: running
      };
    });

    const list =
      computed.length > 0
        ? [...computed].reverse()
        : getProductTotalStock(prod) > 0
          ? [
              {
                id: `led-init-${prod.id}`,
                productId: prod.id,
                productName: prod.name,
                date: "-",
                refNumber: `SALDO-${prod.sku}`,
                type: "PEMBELIAN",
                batch: prod.batches?.[0]?.batchNumber || "STOK-AKTIF",
                expiryDate: prod.batches?.[0]?.expiryDate || "-",
                qtyIn: getProductTotalStock(prod),
                qtyOut: 0,
                balance: getProductTotalStock(prod),
                unit: prod.baseUnit,
                notes: "Saldo stok aktif tercatat di database",
                operator: "Sistem"
              }
            ]
          : [];

    if (selectedLedgerTypeFilter === "ALL") return list;
    return list.filter((e) => e.type === selectedLedgerTypeFilter);
  });
</script>

<div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-5">
  <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
    <div>
      <span class="text-xs font-bold text-slate-400 uppercase tracking-wider block">
        Kartu Stok & Audit Mutasi
      </span>
      <h2 class="text-lg md:text-xl font-black text-slate-900 mt-0.5 flex items-center gap-2">
        <span>{selectedProductForCard?.name}</span>
      </h2>
      <div class="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1.5">
        <span>SKU: <strong class="text-slate-700 font-mono">{selectedProductForCard?.sku}</strong></span>
        <span>Satuan Dasar: <strong class="text-slate-700">{selectedProductForCard?.baseUnit}</strong></span>
        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl {curStock < 0 ? 'bg-rose-50 border border-rose-200 text-rose-800' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'} font-bold">
          <span class="hidden md:inline">Saldo Sistem Saat Ini:</span>
          <strong class="font-mono {curStock < 0 ? 'text-rose-700' : 'text-emerald-700'} text-sm">
            {curStock}
          </strong>
          {#if curStock < 0}
            <span class="ml-1 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-600 text-white font-black animate-pulse">
              ⚠️ Stok Minus (Rekon)
            </span>
          {/if}
        </span>
      </div>
    </div>

    <!-- Drug & Mutation Filter -->
    <div class="flex flex-col lg:items-end gap-2">
      <!-- Baris 1: Select Mutasi & Tombol Opname -->
      <div class="flex flex-wrap items-center lg:justify-end gap-2">
        <Select
          bind:value={selectedLedgerTypeFilter}
          size="sm"
          align="right"
          options={[
            { value: "ALL", label: "Semua Mutasi" },
            { value: "PEMBELIAN", label: "Pembelian PBF (+)" },
            { value: "PENJUALAN", label: "Penjualan Kasir POS (-)" },
            { value: "RESEP_DOKTER", label: "Pelayanan Resep Dokter (-)" },
            { value: "PENGIRIMAN_CABANG", label: "Pengiriman Antar-Cabang (-)" },
            { value: "PENERIMAAN_CABANG", label: "Penerimaan Antar-Cabang (+)" },
            { value: "KONSINYASI", label: "Penerimaan Konsinyasi (+)" },
            { value: "OPNAME", label: "Stok Opname / Koreksi Fisik (+/-)" },
            { value: "RETUR_JUAL", label: "Retur Penjualan Pasien (+)" },
            { value: "RETUR_BELI", label: "Retur Pembelian ke PBF (-)" },
            { value: "VOID_BELI", label: "Pembatalan Faktur (-)" },
            { value: "DEFICIT_OVERSELL", label: "Stok Minus Kasir (Audit APA)" },
            { value: "TUKAR_STOK_MASUK", label: "Tukar Stok Masuk (+)" },
            { value: "TUKAR_STOK_KELUAR", label: "Tukar Stok Keluar (-)" }
          ]}
        />

        {#if canAdjust}
          <button
            type="button"
            onclick={() => onOpenOpname(selectedProductForCard?.id)}
            class="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Scale class="w-3.5 h-3.5" />
            <span>Adjust</span>
          </button>
        {/if}
      </div>

      <!-- Baris 2: Select Pilih Obat -->
      <div class="flex items-center lg:justify-end gap-2 w-full sm:w-auto">
        <label for="select-drug" class="text-xs font-bold text-slate-600 shrink-0">Pilih Obat:</label>
        <SearchableSelect
          id="select-drug"
          bind:value={selectedProductIdForCard}
          variant="default"
          size="sm"
          align="right"
          minMenuWidth={300}
          class="flex-1 sm:w-72"
          searchPlaceholder="Cari nama obat atau SKU..."
          options={products.map((p) => ({
            value: p.id,
            label: p.name,
            sublabel: `SKU: ${p.sku} • Stok: ${getProductTotalStock(p)} ${p.baseUnit}`
          }))}
        />
      </div>
    </div>
  </div>

  <!-- APA Deficit Oversell Alert Banner (hanya tampil jika masih ada defisit aktif belum direkonsiliasi) -->
  {#if curStock < 0 || Number(selectedProductForCard?.unbatchedDeficit || 0) > 0}
    <div class="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 text-rose-900">
      <div class="flex items-center gap-2">
        <AlertTriangle class="w-4 h-4 text-rose-600 flex-shrink-0" />
        <span><strong>Audit APA & Rekonsiliasi Stok Minus:</strong> Terdapat transaksi penjualan kasir saat stok 0. Selesaikan melalui Input Faktur, Adjust/Opname, Tukar Stok (Salah SKU), Retur, atau Transfer Masuk.</span>
      </div>
    </div>
  {/if}

  <!-- Batch Breakdown Banner -->
  {#if selectedProductForCard}
    <div class="bg-slate-50 rounded-xl p-3 border border-slate-200/70 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div class="font-bold text-slate-600 flex items-center gap-1.5">
        <Info class="w-4 h-4 text-brand-blue" />
        <span>Rincian Batch Aktif (FEFO Order):</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        {#each selectedProductForCard.batches || [] as b}
          {@const bExp = evaluateExpiryStatus(b.expiryDate, normalizedExpiryDays)}
          {@const bCls = getExpiryLevelClasses(bExp.level)}
          <div class="px-2.5 py-1 rounded-lg border font-mono text-[11px] flex items-center gap-2 {bCls.pill}">
            <span class="font-bold text-slate-800">{b.batchNumber}</span>
            <span class="text-slate-300">|</span>
            <span class="font-semibold {bCls.edText}">
              <span class="hidden md:inline">ED: </span>{b.expiryDate} <span class="hidden md:inline">({bExp.label})</span>
            </span>
            <span class="text-slate-300">|</span>
            <span class="font-black {b.stock < 0 ? 'text-rose-600' : 'text-emerald-700'}">{b.stock} {selectedProductForCard.baseUnit}</span>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Ledger Table -->
  <div class="overflow-x-auto scrollbar-minimalist">
    <table class="w-full text-left text-xs border-collapse">
      <thead>
        <tr class="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-100">
          <th class="py-3 px-4">Tanggal</th>
          <th class="py-3 px-4">Jenis</th>
          <th class="py-3 px-4">Batch</th>
          <th class="py-3 px-4 text-right">Masuk</th>
          <th class="py-3 px-4 text-right">Keluar</th>
          <th class="py-3 px-4 text-right">Saldo</th>
          <th class="py-3 px-4">Keterangan</th>
          <th class="py-3 px-4 text-center">Petugas</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
        {#if productLedgerEntries.length === 0}
          <tr>
            <td colspan="8" class="py-12 text-center text-slate-400">
              <div class="flex flex-col items-center justify-center gap-2">
                <Package class="w-8 h-8 text-slate-300" />
                <p class="font-bold text-sm text-slate-600">Belum ada riwayat mutasi alur barang untuk obat ini di cabang aktif</p>
                <p class="text-xs text-slate-400">Seluruh transaksi penjualan, pembelian, pengiriman cabang, dan opname terekam otomatis di kartu stok ini.</p>
              </div>
            </td>
          </tr>
        {/if}
        {#each productLedgerEntries as entry}
          <tr class="hover:bg-slate-50/50 {entry.type === 'OPNAME' ? 'bg-amber-50/30' : ''}">
            <td class="py-3 px-4 font-mono text-slate-500 max-w-[160px]">
              {entry.date}
            </td>
            <td class="py-3 px-4">
              <span
                class="px-2 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap {
                  entry.type === 'PEMBELIAN'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : entry.type === 'PENJUALAN'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : entry.type === 'RESEP_DOKTER'
                        ? 'bg-teal-50 text-teal-700 border-teal-200'
                        : entry.type === 'PENGIRIMAN_CABANG'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : entry.type === 'PENERIMAAN_CABANG'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : entry.type === 'KONSINYASI'
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : entry.type === 'OPNAME'
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : entry.type === 'RETUR_JUAL'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : entry.type === 'RETUR_BELI'
                                    ? 'bg-orange-50 text-orange-700 border-orange-200'
                                    : entry.type === 'VOID_BELI'
                                      ? 'bg-slate-100 text-slate-700 border-slate-300'
                                      : entry.type === 'DEFICIT_OVERSELL'
                                        ? 'bg-red-100 text-brand-red-700 border-red-300'
                                        : entry.type === 'TUKAR_STOK_MASUK'
                                          ? 'bg-purple-100 text-purple-800 border-purple-300'
                                          : entry.type === 'TUKAR_STOK_KELUAR'
                                            ? 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300'
                                            : 'bg-slate-50 text-slate-700 border-slate-200'
                }"
              >
                {
                  entry.type === 'PEMBELIAN'
                    ? 'PEMBELIAN PBF'
                    : entry.type === 'PENJUALAN'
                      ? 'KASIR POS'
                      : entry.type === 'RESEP_DOKTER'
                        ? 'RESEP DOKTER'
                        : entry.type === 'PENGIRIMAN_CABANG'
                          ? 'TRANSFER KELUAR'
                          : entry.type === 'PENERIMAAN_CABANG'
                            ? 'TRANSFER MASUK'
                            : entry.type === 'KONSINYASI'
                              ? 'KONSINYASI'
                              : entry.type === 'OPNAME'
                                ? 'STOK OPNAME'
                                : entry.type === 'RETUR_JUAL'
                                  ? 'RETUR PASIEN'
                                  : entry.type === 'RETUR_BELI'
                                    ? 'RETUR KE PBF'
                                    : entry.type === 'VOID_BELI'
                                      ? 'VOID FAKTUR'
                                      : entry.type === 'DEFICIT_OVERSELL'
                                        ? 'STOK MINUS (POS)'
                                        : entry.type === 'TUKAR_STOK_MASUK'
                                          ? 'TUKAR STOK (+)'
                                          : entry.type === 'TUKAR_STOK_KELUAR'
                                            ? 'TUKAR STOK (-)'
                                            : entry.type
                }
              </span>
            </td>
            <td class="py-3 px-4 font-mono text-slate-600 min-w-[120px]">
              <div>{entry.batch}</div>
              {#if entry.expiryDate && entry.expiryDate !== '-'}
                <div class="text-[10px] text-slate-400">ED: {entry.expiryDate}</div>
              {/if}
            </td>
            <td class="py-3 px-4 text-right font-bold text-emerald-600 font-mono">
              {entry.qtyIn > 0 ? `+${entry.qtyIn}` : "-"}
            </td>
            <td class="py-3 px-4 text-right font-bold text-brand-red-600 font-mono">
              {entry.qtyOut > 0 ? `-${entry.qtyOut}` : "-"}
            </td>
            <td class="py-3 px-4 text-right font-black {entry.balance < 0 ? 'text-rose-600' : 'text-slate-900'} font-mono">
              {entry.balance}
            </td>
            <td class="py-3 px-4 text-slate-600 max-w-xs" title={entry.notes}>
              {entry.notes}
            </td>
            <td class="py-3 px-4 text-center text-slate-500 font-semibold whitespace-nowrap">
              {entry.operator}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>
