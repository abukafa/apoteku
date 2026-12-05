<script lang="ts">
  import { X, Printer } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();

  let returnBranch = $derived.by(() => {
    const rec =
      ctrl.selectedDetailType === "PENJUALAN"
        ? ctrl.selectedCustomerReturn
        : ctrl.selectedSupplierReturn;
    if (!rec) return ctrl.branches[0] || null;
    return (
      ctrl.branches.find(
        (b: any) =>
          (rec.branchId && b.id === rec.branchId) ||
          (rec.branchName && b.name === rec.branchName)
      ) ||
      ctrl.branches[0] ||
      null
    );
  });

  let returnBranchTitle = $derived.by(() => {
    const rec =
      ctrl.selectedDetailType === "PENJUALAN"
        ? ctrl.selectedCustomerReturn
        : ctrl.selectedSupplierReturn;
    return returnBranch?.name || rec?.branchName || tenantStore.current.name;
  });
</script>

{#if ctrl.isDetailModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print-active-sheet fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isDetailModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-4 my-auto text-xs print-sheet-card">
      <!-- KOP APOTEK RESMI (DINAMIS PER CABANG) -->
      <div class="border-b-2 border-slate-900 pb-3 text-center space-y-0.5">
        <div class="font-black text-sm uppercase tracking-wide text-slate-900">{returnBranchTitle}</div>
        <div class="text-[11px] text-slate-600">
          SIA: {returnBranch?.siaNumber || returnBranch?.sia || tenantStore.current.siaNumber || "-"} • {returnBranch?.address || (tenantStore.current.city ? `${tenantStore.current.address}, ${tenantStore.current.city}` : tenantStore.current.address)}
        </div>
        <div class="text-[10px] text-slate-500 font-mono">
          Telp: {returnBranch?.phone || tenantStore.current.phone || "-"} • Pengendalian Mutu & Retur Farmasi
        </div>
      </div>

      {#if ctrl.selectedDetailType === "PENJUALAN" && ctrl.selectedCustomerReturn}
        <div class="flex items-center justify-between border-b border-slate-200 pb-2">
          <div>
            <div class="font-mono font-bold text-brand-blue">{ctrl.selectedCustomerReturn.returnNumber}</div>
            <div class="font-black text-slate-900 text-sm uppercase">BUKTI RETUR PENJUALAN KASIR</div>
            <div class="text-[10px] text-slate-500">
              Waktu: {ctrl.selectedCustomerReturn.date} • Kasir: {ctrl.selectedCustomerReturn.cashier}
            </div>
          </div>
          <button
            onclick={() => (ctrl.isDetailModalOpen = false)}
            class="p-1 text-slate-400 hover:text-slate-600 rounded-lg no-print"
            aria-label="Tutup"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-[11px]">
          <div class="flex justify-between">
            <span class="text-slate-500">Struk Referensi:</span>
            <strong class="font-mono text-slate-900">{ctrl.selectedCustomerReturn.originalTrx}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Cabang Pelayanan:</span>
            <strong>{ctrl.selectedCustomerReturn.branchName}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Nama Pelanggan:</span>
            <strong>{ctrl.selectedCustomerReturn.customerName}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Produk Retur:</span>
            <strong class="text-slate-900">{ctrl.selectedCustomerReturn.productName}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Batch & Exp Date:</span>
            <span class="font-mono font-bold text-slate-800">{ctrl.selectedCustomerReturn.batchNo}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Jumlah Diretur:</span>
            <strong>{ctrl.selectedCustomerReturn.qty} {ctrl.selectedCustomerReturn.unit}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Alasan Retur:</span>
            <span class="text-rose-700 font-medium">{ctrl.selectedCustomerReturn.reason}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Disposisi Stok:</span>
            <strong class="{ctrl.selectedCustomerReturn.stockDisposition === 'LAYAK_JUAL' ? 'text-emerald-700' : 'text-amber-700'}">
              {ctrl.selectedCustomerReturn.stockDisposition === "LAYAK_JUAL" ? "Masuk Stok Layak Jual (Restock)" : "Masuk Rak Karantina / Pemusnahan"}
            </strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Metode Kompensasi:</span>
            <strong>{ctrl.selectedCustomerReturn.compensationType === "REFUND_TUNAI" ? "Pengembalian Tunai (Cash Refund)" : "Tukar Produk Baru"}</strong>
          </div>
          <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm">
            <span>Total Pengembalian:</span>
            <span class="font-mono text-brand-red-600">{formatRupiah(ctrl.selectedCustomerReturn.refundAmount)}</span>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4 pt-4 text-center text-[11px] text-slate-600 print-avoid-break">
          <div class="border-t border-slate-200 pt-2">
            <div class="font-bold text-slate-800">Petugas Farmasi</div>
            <div class="mt-8 text-slate-500">({ctrl.selectedCustomerReturn.cashier})</div>
          </div>
          <div class="border-t border-slate-200 pt-2">
            <div class="font-bold text-slate-800">Pelanggan</div>
            <div class="mt-8 text-slate-500">({ctrl.selectedCustomerReturn.customerName})</div>
          </div>
        </div>

      {:else if ctrl.selectedDetailType === "PEMBELIAN" && ctrl.selectedSupplierReturn}
        <div class="flex items-center justify-between border-b border-slate-200 pb-2">
          <div>
            <div class="font-mono font-bold text-brand-blue">{ctrl.selectedSupplierReturn.returnNumber}</div>
            <div class="font-black text-slate-900 text-sm uppercase">NOTA RETUR PEMBELIAN PBF</div>
            <div class="text-[10px] text-slate-500">
              Waktu: {ctrl.selectedSupplierReturn.date} • Petugas: {ctrl.selectedSupplierReturn.pic}
            </div>
          </div>
          <button
            onclick={() => (ctrl.isDetailModalOpen = false)}
            class="p-1 text-slate-400 hover:text-slate-600 rounded-lg no-print"
            aria-label="Tutup"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-[11px]">
          <div class="flex justify-between">
            <span class="text-slate-500">No. Faktur PBF:</span>
            <strong class="font-mono text-slate-900">{ctrl.selectedSupplierReturn.invoiceRef}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Cabang Pengirim Retur:</span>
            <strong>{ctrl.selectedSupplierReturn.branchName}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Distributor Farmasi (PBF):</span>
            <strong class="text-slate-900">{ctrl.selectedSupplierReturn.supplierName}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Produk & Batch:</span>
            <strong class="text-slate-900">{ctrl.selectedSupplierReturn.productName} ({ctrl.selectedSupplierReturn.batchNo})</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Kuantitas Dikembalikan:</span>
            <strong>{ctrl.selectedSupplierReturn.qty} {ctrl.selectedSupplierReturn.unit}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Alasan Retur PBF:</span>
            <span class="text-rose-700 font-medium">{ctrl.selectedSupplierReturn.reason}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-500">Mekanisme Klaim:</span>
            <strong>{ctrl.selectedSupplierReturn.settlementType === "NOTA_KREDIT" ? "Potong Tagihan Hutang (Nota Kredit)" : "Tukar Barang / Batch Baru"}</strong>
          </div>
          {#if ctrl.selectedSupplierReturn.creditNoteNo}
            <div class="flex justify-between text-emerald-700">
              <span>No. Dokumen Nota Kredit:</span>
              <strong class="font-mono">{ctrl.selectedSupplierReturn.creditNoteNo}</strong>
            </div>
          {/if}
          <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm">
            <span>Nilai Klaim ke PBF:</span>
            <span class="font-mono text-brand-blue">{formatRupiah(ctrl.selectedSupplierReturn.totalValue)}</span>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4 pt-4 text-center text-[11px] text-slate-600 print-avoid-break">
          <div class="border-t border-slate-200 pt-2">
            <div class="font-bold text-slate-800">Apoteker / Logistik Apotek</div>
            <div class="mt-8 text-slate-500">({ctrl.selectedSupplierReturn.pic})</div>
          </div>
          <div class="border-t border-slate-200 pt-2">
            <div class="font-bold text-slate-800">Petugas / Ekspedisi PBF</div>
            <div class="mt-8 text-slate-500">({ctrl.selectedSupplierReturn.supplierName})</div>
          </div>
        </div>
      {/if}

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2 no-print">
        <button
          type="button"
          onclick={() => (ctrl.isDetailModalOpen = false)}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs transition-colors"
        >
          Tutup
        </button>
        <button
          type="button"
          onclick={() => {
            window.print();
          }}
          class="px-4 py-1.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold inline-flex items-center gap-1.5 text-xs shadow-sm transition-colors"
        >
          <Printer class="w-3.5 h-3.5" />
          <span>Cetak Nota Retur (A5)</span>
        </button>
      </div>
    </div>
  </div>
{/if}
