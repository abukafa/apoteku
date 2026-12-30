<script lang="ts">
  import {
    RotateCcw,
    X,
    FileText,
    CheckCircle2,
    AlertCircle,
    Store
  } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

{#if ctrl.isAddReturModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) ctrl.isAddReturModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <RotateCcw class="w-5 h-5 text-brand-red-600" />
          <span>Input Pengajuan Retur Baru</span>
        </div>
        <button
          onclick={() => (ctrl.isAddReturModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label for="ret-type" class="font-bold text-slate-700 block mb-1">Jenis Retur</label>
          <Select
            id="ret-type"
            value={ctrl.newReturForm.returCategory}
            onchange={(val) => {
              ctrl.newReturForm.returCategory = val as "PENJUALAN" | "PEMBELIAN";
              if (val === "PENJUALAN") {
                const branchSales = ctrl.salesInvoices.filter(
                  (s) => !s.branchId || s.branchId === ctrl.newReturForm.branchId
                );
                if (branchSales.length > 0) {
                  ctrl.handleSaleInvoiceChange(branchSales[0].invoiceNo);
                } else {
                  ctrl.newReturForm.referenceNo = "";
                  ctrl.newReturForm.customerName = ctrl.customers[0]?.name || "Pelanggan Umum (Walk-in)";
                }
              } else {
                const branchPurchases = ctrl.purchaseInvoices.filter(
                  (p) => !p.branchId || p.branchId === ctrl.newReturForm.branchId
                );
                if (branchPurchases.length > 0) {
                  ctrl.handlePurchaseInvoiceChange(branchPurchases[0].invoiceNumber);
                } else {
                  ctrl.newReturForm.referenceNo = "";
                  ctrl.newReturForm.supplierName = ctrl.suppliers[0]?.name || "Distributor PBF";
                }
              }
            }}
            options={[
              ...(ctrl.canCustomerReturn ? [{ value: "PENJUALAN", label: "Retur Penjualan (Dari Pelanggan)" }] : []),
              ...(ctrl.canSupplierReturn ? [{ value: "PEMBELIAN", label: "Retur Pembelian (Ke PBF)" }] : [])
            ]}
          />
        </div>

        <div>
          {#if authStore.canSelectBranch}
            <label for="ret-branch" class="font-bold text-slate-700 block mb-1">Cabang Apotek</label>
            <Select
              id="ret-branch"
              value={ctrl.newReturForm.branchId}
              onchange={async (val) => {
                ctrl.newReturForm.branchId = val;
                await Promise.all([
                  ctrl.loadProductsForBranch(val),
                  ctrl.checkBranchShift(val)
                ]);
              }}
              options={ctrl.branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          {:else}
            <span class="font-bold text-slate-700 block mb-1">Cabang Apotek</span>
            <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
              <Store class="w-4 h-4 text-brand-blue" />
              <span>
                {authStore.user?.branchName ||
                  ctrl.branches.find((b) => b.id === ctrl.newReturForm.branchId)?.name ||
                  "Cabang Utama"}
              </span>
            </div>
          {/if}
        </div>

        {#if ctrl.newReturForm.returCategory === "PENJUALAN"}
          <div>
            <label for="ret-ref-jl" class="font-bold text-slate-700 block mb-1 flex items-center gap-1">
              <FileText class="w-3.5 h-3.5 text-brand-blue" />
              <span>No. Struk Kasir Referensi</span>
            </label>
            {#if ctrl.branchSalesInvoices.length > 0}
              <Select
                id="ret-ref-jl"
                value={ctrl.newReturForm.referenceNo}
                onchange={ctrl.handleSaleInvoiceChange}
                options={[
                  { value: "", label: "-- Input Manual / Walk-in --" },
                  ...ctrl.branchSalesInvoices.map((s) => ({
                    value: s.invoiceNo,
                    label: `${s.invoiceNo} • ${s.customerName || s.patientName || 'Umum'} (${formatRupiah(s.grandTotal)})`
                  }))
                ]}
              />
            {:else}
              <input
                id="ret-ref-jl"
                type="text"
                bind:value={ctrl.newReturForm.referenceNo}
                placeholder="Contoh: INV/... (Opsional)"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
              />
            {/if}
          </div>
          <div>
            <label for="ret-cust" class="font-bold text-slate-700 block mb-1">
              Pelanggan / Pasien
              {#if ctrl.selectedSaleInvoice}
                <span class="text-[10px] text-emerald-700 font-bold ml-1">(Dari Struk)</span>
              {/if}
            </label>
            {#if ctrl.selectedSaleInvoice}
              <div class="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800">
                {ctrl.newReturForm.customerName || "Pelanggan Umum"}
              </div>
            {:else}
              <SearchableSelect
                id="ret-cust"
                value={ctrl.newReturForm.customerName}
                onchange={(val) => (ctrl.newReturForm.customerName = val)}
                searchPlaceholder="Cari pelanggan..."
                options={ctrl.customers.map((c) => ({
                  value: c.name,
                  label: c.name,
                  sublabel: c.code || c.phone || "Pelanggan"
                }))}
              />
            {/if}
          </div>
        {:else}
          <div>
            <label for="ret-ref-bl" class="font-bold text-slate-700 block mb-1 flex items-center gap-1">
              <FileText class="w-3.5 h-3.5 text-brand-blue" />
              <span>No. Faktur PBF Referensi</span>
            </label>
            {#if ctrl.branchPurchaseInvoices.length > 0}
              <Select
                id="ret-ref-bl"
                value={ctrl.newReturForm.referenceNo}
                onchange={ctrl.handlePurchaseInvoiceChange}
                options={ctrl.branchPurchaseInvoices.map((inv) => ({
                  value: inv.invoiceNumber,
                  label: `${inv.invoiceNumber} • ${inv.supplierName}`
                }))}
              />
            {:else}
              <input
                id="ret-ref-bl"
                type="text"
                bind:value={ctrl.newReturForm.referenceNo}
                placeholder="FP-PBF-..."
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
              />
            {/if}
          </div>
          <div>
            <label for="ret-sup" class="font-bold text-slate-700 block mb-1">
              Distributor PBF
              {#if ctrl.selectedPurchaseInvoice}
                <span class="text-[10px] text-emerald-700 font-bold ml-1">(Dari Faktur)</span>
              {/if}
            </label>
            {#if ctrl.selectedPurchaseInvoice}
              <div class="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800">
                {ctrl.newReturForm.supplierName || "Distributor PBF"}
              </div>
            {:else}
              <SearchableSelect
                id="ret-sup"
                value={ctrl.newReturForm.supplierName}
                onchange={(val) => (ctrl.newReturForm.supplierName = val)}
                searchPlaceholder="Cari distributor PBF..."
                options={ctrl.suppliers.map((s) => ({
                  value: s.name,
                  label: s.name,
                  sublabel: s.code || s.phone || "Distributor PBF"
                }))}
              />
            {/if}
          </div>
        {/if}

        <div class="col-span-2">
          <label for="ret-prod" class="font-bold text-slate-700 block mb-1 flex items-center justify-between">
            <span>
              Produk Obat Diretur
              {#if ctrl.selectedSaleInvoice}
                <span class="text-brand-blue font-bold text-[11px] ml-1">
                  (Daftar Obat pada Struk {ctrl.selectedSaleInvoice.invoiceNo})
                </span>
              {:else if ctrl.selectedPurchaseInvoice}
                <span class="text-brand-blue font-bold text-[11px] ml-1">
                  (Daftar Obat pada Faktur PBF {ctrl.selectedPurchaseInvoice.invoiceNumber})
                </span>
              {:else}
                <span class="text-slate-500 font-normal text-[11px] ml-1">
                  ({ctrl.eligibleProducts.length} Obat Tersedia di Cabang)
                </span>
              {/if}
            </span>
            {#if ctrl.maxAllowedQty !== undefined}
              <span class="text-emerald-700 font-bold text-[11px]">
                Maks. Retur: {ctrl.maxAllowedQty} {ctrl.newReturForm.unit}
              </span>
            {/if}
          </label>
          <SearchableSelect
            id="ret-prod"
            value={ctrl.newReturForm.productName}
            onchange={ctrl.handleProductSelect}
            searchPlaceholder="Cari nama obat yang dibeli..."
            options={ctrl.eligibleProducts.map((p: any) => ({
              value: p.name,
              label: p.name,
              sublabel:
                p.purchasedQty !== undefined
                  ? `Dibeli: ${p.purchasedQty} ${p.baseUnit || ''} @ ${formatRupiah(p.price)} • Batch: ${p.batchNo || '-'}`
                  : `Stok Cabang: ${p.stock ?? p.totalStock ?? 0} ${p.baseUnit || ''} • SKU: ${p.sku || '-'}`
            }))}
          />
        </div>

        <div>
          <label for="ret-batch" class="font-bold text-slate-700 block mb-1">Nomor Batch</label>
          <input
            id="ret-batch"
            type="text"
            bind:value={ctrl.newReturForm.batchNo}
            placeholder="Nomor batch obat"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono uppercase font-bold"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label for="ret-qty" class="font-bold text-slate-700 block mb-1">Qty Retur</label>
            <input
              id="ret-qty"
              type="number"
              min="1"
              max={ctrl.maxAllowedQty || 9999}
              bind:value={ctrl.newReturForm.qty}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-center"
            />
          </div>
          <div>
            <label for="ret-unit" class="font-bold text-slate-700 block mb-1">Satuan</label>
            <Select
              id="ret-unit"
              value={ctrl.newReturForm.unit}
              onchange={ctrl.handleUnitChange}
              options={ctrl.availableUnits}
            />
          </div>
        </div>

        <div>
          <label for="ret-price" class="font-bold text-slate-700 block mb-1">Nilai Satuan (Rp)</label>
          <input
            id="ret-price"
            type="number"
            bind:value={ctrl.newReturForm.unitPrice}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
          />
        </div>

        {#if ctrl.newReturForm.returCategory === "PENJUALAN"}
          <div>
            <label for="ret-disp" class="font-bold text-slate-700 block mb-1">Perlakuan Stok Fisik</label>
            <Select
              id="ret-disp"
              value={ctrl.newReturForm.stockDisposition}
              onchange={(val) =>
                (ctrl.newReturForm.stockDisposition = val as "LAYAK_JUAL" | "KARANTINA")}
              options={[
                { value: "LAYAK_JUAL", label: "Kembali ke Stok Layak Jual" },
                { value: "KARANTINA", label: "Pisahkan ke Rak Karantina" }
              ]}
            />
          </div>
          <div class="col-span-2">
            <label for="ret-comp" class="font-bold text-slate-700 block mb-1">Kompensasi ke Pelanggan</label>
            <Select
              id="ret-comp"
              value={ctrl.newReturForm.compensationType}
              onchange={(val) =>
                (ctrl.newReturForm.compensationType = val as "REFUND_TUNAI" | "TUKAR_BARANG")}
              options={[
                { value: "REFUND_TUNAI", label: "Refund Tunai (Kas Kasir)" },
                { value: "TUKAR_BARANG", label: "Tukar Barang / Replacement" }
              ]}
            />
          </div>

          <!-- PEMBERITAHUAN SHIFT KASIR UNTUK REFUND TUNAI -->
          {#if ctrl.newReturForm.compensationType === "REFUND_TUNAI"}
            <div class="col-span-2">
              {#if ctrl.activeShift}
                <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                  <CheckCircle2 class="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div class="font-bold">Shift Kasir Aktif: Shift #{ctrl.activeShift.shiftNumber} ({ctrl.activeShift.shiftName || "Sedang Berjalan"})</div>
                    <div class="text-[11px] text-emerald-700">Pengeluaran kas refund tunai akan dicatat otomatis ke laci kasir dan disinkronkan saat tutup shift.</div>
                  </div>
                </div>
              {:else}
                <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                  <AlertCircle class="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <div class="font-bold">Perhatian: Shift Kasir Belum Dibuka</div>
                    <div class="text-[11px] text-amber-700">Pengembalian uang tunai (Refund Tunai) sebaiknya diproses saat shift kasir buka agar uang keluar dari laci kasir dapat dipertanggungjawabkan saat rekonsiliasi Z-Report.</div>
                  </div>
                </div>
              {/if}
            </div>
          {/if}
        {:else}
          <div>
            <label for="ret-settle" class="font-bold text-slate-700 block mb-1">Mekanisme Klaim PBF</label>
            <Select
              id="ret-settle"
              value={ctrl.newReturForm.settlementType}
              onchange={(val) =>
                (ctrl.newReturForm.settlementType = val as "NOTA_KREDIT" | "TUKAR_BATCH")}
              options={[
                { value: "NOTA_KREDIT", label: "Nota Kredit (Potong Hutang Faktur)" },
                { value: "TUKAR_BATCH", label: "Tukar Batch Baru (Barang Pengganti)" }
              ]}
            />
          </div>
        {/if}

        <div class="col-span-2">
          <label for="ret-reason" class="font-bold text-slate-700 block mb-1">Alasan Pengembalian</label>
          <textarea
            id="ret-reason"
            rows="2"
            bind:value={ctrl.newReturForm.reason}
            placeholder="Contoh: ED < 6 bulan / Kemasan blister cacat / Salah beli dosis resep..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
          ></textarea>
        </div>
      </div>

      <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
        <span class="text-slate-600 font-semibold">Total Nilai Retur:</span>
        <span class="font-mono font-black text-brand-red-600 text-sm">
          {formatRupiah(ctrl.newReturCalculatedTotal)}
        </span>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (ctrl.isAddReturModalOpen = false)}
          disabled={ctrl.isSubmitting}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={ctrl.handleSaveNewRetur}
          disabled={ctrl.isSubmitting}
          class="px-4 py-2 rounded-xl bg-brand-red-600 hover:bg-brand-red-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if ctrl.isSubmitting}
            <span class="animate-spin text-sm">•</span>
            <span>Menyimpan...</span>
          {:else}
            <span>Konfirmasi Retur</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
