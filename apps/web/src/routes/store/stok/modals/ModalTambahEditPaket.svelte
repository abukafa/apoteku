<script lang="ts">
  import { Package, X, Plus, Trash2, AlertTriangle } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import { formatRupiah } from "@apoteku/core";
  import { getProductTotalStock } from "../utils";

  let {
    open = $bindable(false),
    editingBundle = null,
    bundleForm = $bindable({
      id: "",
      sku: "",
      barcode: "",
      name: "",
      salePrice: 0,
      rackLocation: "",
      indications: "",
      items: [] as Array<{
        componentProductId: string;
        name: string;
        sku: string;
        baseUnit: string;
        regularPrice: number;
        buyPrice: number;
        quantity: number;
      }>
    }),
    products = [],
    selectedBranchName = "Cabang Aktif",
    onSave
  }: {
    open?: boolean;
    editingBundle?: any | null;
    bundleForm: {
      id: string;
      sku: string;
      barcode?: string;
      name: string;
      salePrice: number;
      rackLocation?: string;
      indications?: string;
      items: Array<{
        componentProductId: string;
        name: string;
        sku: string;
        baseUnit: string;
        regularPrice: number;
        buyPrice: number;
        quantity: number;
      }>;
    };
    products: any[];
    selectedBranchName?: string;
    onSave: () => Promise<void>;
  } = $props();

  let selectedComponentId = $state("");
  let selectedComponentQty = $state(1);

  let bundleTotalRegularPrice = $derived(
    bundleForm.items.reduce((sum, it) => sum + (it.regularPrice * it.quantity), 0)
  );
  let bundleSavingsAmount = $derived(
    Math.max(0, bundleTotalRegularPrice - (bundleForm.salePrice || 0))
  );
  let bundleSavingsPercent = $derived(
    bundleTotalRegularPrice > 0 ? Math.round((bundleSavingsAmount / bundleTotalRegularPrice) * 100) : 0
  );

  let bundleEstimatedVirtualStock = $derived.by(() => {
    if (bundleForm.items.length === 0) return 0;
    let minStock = Infinity;
    for (const item of bundleForm.items) {
      const prod = products.find((p) => p.id === item.componentProductId);
      const stock = prod ? getProductTotalStock(prod) : 0;
      const possible = item.quantity > 0 ? Math.floor(stock / item.quantity) : 0;
      if (possible < minStock) {
        minStock = possible;
      }
    }
    return minStock === Infinity ? 0 : minStock;
  });

  function addComponentToBundle() {
    if (!selectedComponentId) return;
    const prod = products.find((p) => p.id === selectedComponentId);
    if (!prod) return;

    const existingIndex = bundleForm.items.findIndex(
      (it) => it.componentProductId === selectedComponentId
    );
    const regularPrice = Number(prod.price || prod.sellPrice || prod.referenceBuyPriceBase || 0);
    const buyPrice = Number(prod.buyPrice || prod.referenceBuyPriceBase || 0);

    if (existingIndex >= 0) {
      bundleForm.items[existingIndex].quantity += Number(selectedComponentQty || 1);
    } else {
      bundleForm.items.push({
        componentProductId: prod.id,
        name: prod.name,
        sku: prod.sku,
        baseUnit: prod.baseUnit || "TABLET",
        regularPrice,
        buyPrice,
        quantity: Math.max(1, Number(selectedComponentQty || 1))
      });
    }

    selectedComponentId = "";
    selectedComponentQty = 1;
  }

  function removeComponentFromBundle(index: number) {
    bundleForm.items = bundleForm.items.filter((_, i) => i !== index);
  }
</script>

{#if open}
  <div use:portal data-modal-overlay class="modal-overlay fixed inset-0 bg-[#0a192f]/60 backdrop-blur-xs z-[100] flex items-center justify-center p-4 overflow-y-auto">
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="font-bold text-sm text-slate-800 flex items-center gap-2">
          <Package class="w-5 h-5 text-purple-600" />
          <span>{editingBundle ? "Edit Paket Bundling Produk" : "Buat Paket Bundling Baru"}</span>
        </h3>
        <button type="button" onclick={() => (open = false)} class="p-1 rounded-lg text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div>
          <label for="bundle-form-sku" class="block font-bold text-slate-700 mb-1">SKU Paket <span class="text-rose-500">*</span></label>
          <input
            id="bundle-form-sku"
            type="text"
            bind:value={bundleForm.sku}
            placeholder="misal: PKT-FLU-01"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs uppercase focus:ring-2 focus:ring-purple-500"
          />
        </div>
        <div>
          <label for="bundle-form-barcode" class="block font-bold text-slate-700 mb-1">Barcode Paket (Opsional)</label>
          <input
            id="bundle-form-barcode"
            type="text"
            bind:value={bundleForm.barcode}
            placeholder="Scan barcode paket jika ada"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:ring-2 focus:ring-purple-500"
          />
        </div>
        <div class="sm:col-span-2">
          <label for="bundle-form-name" class="block font-bold text-slate-700 mb-1">Nama Paket Produk <span class="text-rose-500">*</span></label>
          <input
            id="bundle-form-name"
            type="text"
            bind:value={bundleForm.name}
            placeholder="misal: Paket Flu & Batuk Plus Vitamin C"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-purple-500"
          />
        </div>
        <div>
          <label for="bundle-form-rack" class="block font-bold text-slate-700 mb-1">Lokasi Rak Display</label>
          <input
            id="bundle-form-rack"
            type="text"
            bind:value={bundleForm.rackLocation}
            placeholder="misal: RAK-ETALASE-1"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500"
          />
        </div>
        <div>
          <label for="bundle-form-price" class="block font-bold text-purple-900 mb-1">Harga Jual Paket (Rp) <span class="text-rose-500">*</span></label>
          <input
            id="bundle-form-price"
            type="number"
            bind:value={bundleForm.salePrice}
            min="0"
            step="1000"
            placeholder="0"
            class="w-full px-3 py-2 rounded-xl border-2 border-purple-400 font-mono font-bold text-xs text-purple-900 focus:ring-2 focus:ring-purple-500"
          />
        </div>
        <div class="sm:col-span-2">
          <label for="bundle-form-indications" class="block font-bold text-slate-700 mb-1">Indikasi / Manfaat Paket</label>
          <textarea
            id="bundle-form-indications"
            bind:value={bundleForm.indications}
            rows="2"
            placeholder="Penjelasan ringkas paket untuk panduan kasir/pasien..."
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-purple-500"
          ></textarea>
        </div>
      </div>

      <!-- KOMPONEN OBAT PENYUSUN -->
      <div class="border-t border-slate-100 pt-3 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="font-bold text-xs text-slate-800">Komponen Obat Penyusun Paket:</span>
          <span class="text-[11px] text-slate-500 font-medium">{bundleForm.items.length} obat terpilih</span>
        </div>

        <!-- Component Selector -->
        <div class="flex flex-col sm:flex-row items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
          <div class="flex-1 w-full">
            <SearchableSelect
              id="bundle-component-picker"
              bind:value={selectedComponentId}
              searchPlaceholder="Pilih obat komponen penyusun..."
              options={products.filter((p: any) => p.id !== bundleForm.id).map((p: any) => {
                const stock = getProductTotalStock(p);
                return {
                  value: p.id,
                  label: p.name,
                  sublabel: `SKU: ${p.sku} • Stok Fisik: ${stock} ${p.baseUnit} • Rp ${Number(p.price || p.sellPrice || 0).toLocaleString("id-ID")}/${p.baseUnit}`,
                  badge: `${stock} ${p.baseUnit}`,
                  badgeClass: stock > 0 ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500 border border-slate-200"
                };
              })}
            />
          </div>
          <div class="w-full sm:w-28 flex items-center gap-1">
            <input
              type="number"
              min="1"
              bind:value={selectedComponentQty}
              class="w-full px-2.5 py-2.5 rounded-xl border border-slate-300 font-mono text-xs text-center font-bold"
              placeholder="Qty"
            />
          </div>
          <button
            type="button"
            onclick={addComponentToBundle}
            disabled={!selectedComponentId}
            class="w-full sm:w-auto px-3.5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>
        </div>

        <!-- Component Items Table -->
        {#if bundleForm.items.length > 0}
          <div class="border border-slate-200 rounded-xl overflow-hidden text-xs max-h-56 overflow-y-auto">
            <table class="w-full text-left">
              <thead class="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 sticky top-0">
                <tr>
                  <th class="py-2 px-3">Nama Obat Komponen</th>
                  <th class="py-2 px-2.5 text-center">Stok Fisik ({selectedBranchName})</th>
                  <th class="py-2 px-2.5 text-center">Isi / Qty</th>
                  <th class="py-2 px-3 text-right">Harga Satuan</th>
                  <th class="py-2 px-3 text-right">Subtotal Normal</th>
                  <th class="py-2 px-2 text-center w-8">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                {#each bundleForm.items as item, idx}
                  {@const compProd = products.find((p: any) => p.id === item.componentProductId)}
                  {@const compStock = compProd ? getProductTotalStock(compProd) : 0}
                  {@const maxForThis = item.quantity > 0 ? Math.floor(compStock / item.quantity) : 0}
                  <tr class="hover:bg-slate-50">
                    <td class="py-2 px-3 font-semibold text-slate-800">
                      {item.name}
                      <span class="text-[10px] text-slate-400 block font-mono">{item.sku}</span>
                    </td>
                    <td class="py-2 px-2.5 text-center">
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold {compStock > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}">
                        {compStock} {item.baseUnit}
                      </span>
                      <span class="text-[9px] text-slate-400 block mt-0.5 font-medium">Bisa {maxForThis} pkt</span>
                    </td>
                    <td class="py-2 px-2.5 text-center">
                      <input
                        type="number"
                        min="1"
                        bind:value={item.quantity}
                        class="w-16 px-1.5 py-0.5 rounded border border-slate-200 text-center font-mono font-bold"
                      />
                      <span class="text-[10px] text-slate-500 block">{item.baseUnit}</span>
                    </td>
                    <td class="py-2 px-3 text-right font-mono text-slate-600">
                      {formatRupiah(item.regularPrice)}
                    </td>
                    <td class="py-2 px-3 text-right font-mono font-bold text-slate-800">
                      {formatRupiah(item.regularPrice * item.quantity)}
                    </td>
                    <td class="py-2 px-2 text-center">
                      <button
                        type="button"
                        onclick={() => removeComponentFromBundle(idx)}
                        class="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      >
                        <Trash2 class="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}

        <!-- LIVE PRICE & ESTIMATED STOCK COMPARISON BAR -->
        <div class="bg-purple-50/70 border border-purple-200 rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div class="flex items-center gap-4 flex-wrap">
            <div>
              <span class="text-[10px] text-slate-500 block font-bold">TOTAL HARGA NORMAL</span>
              <span class="font-mono text-sm font-bold text-slate-700">{formatRupiah(bundleTotalRegularPrice)}</span>
            </div>
            <div class="text-purple-300 font-bold">&rarr;</div>
            <div>
              <span class="text-[10px] text-purple-700 block font-bold">HARGA JUAL PAKET</span>
              <span class="font-mono text-sm font-black text-purple-900">{formatRupiah(bundleForm.salePrice)}</span>
            </div>
            {#if bundleSavingsAmount > 0}
              <div class="text-purple-300 font-bold">|</div>
              <div>
                <span class="text-[10px] text-emerald-700 block font-bold">HEMAT PASIEN</span>
                <span class="font-mono text-xs font-black text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full inline-block">
                  {formatRupiah(bundleSavingsAmount)} ({bundleSavingsPercent}%)
                </span>
              </div>
            {/if}
          </div>
          <div class="flex items-center gap-2">
            <div class="text-right">
              <span class="text-[10px] text-purple-700 block font-bold">ESTIMASI STOK TERSEDIA</span>
              <span class="font-mono text-xs font-black px-2.5 py-1 rounded-lg inline-flex items-center gap-1 {bundleEstimatedVirtualStock > 0 ? 'bg-indigo-600 text-white shadow-xs' : 'bg-rose-100 text-rose-700 border border-rose-200'}">
                {bundleEstimatedVirtualStock} Paket
              </span>
            </div>
          </div>
        </div>

        {#if bundleForm.items.length > 0 && bundleEstimatedVirtualStock === 0}
          <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-start gap-2">
            <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Stok paket saat ini: 0 Paket.</strong> Ada obat komponen penyusun yang belum memiliki saldo stok fisik di cabang <strong>{selectedBranchName}</strong>. Paket tetap aman disimpan. Stok paket akan otomatis terisi saat stok fisik obat komponen ditambahkan (melalui <em>Stok Opname Masuk</em> atau <em>Penerimaan Faktur Pembelian PBF</em>).
            </div>
          </div>
        {/if}
      </div>

      <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={onSave}
          class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <span>{editingBundle ? "Simpan Perubahan Paket" : "Terbitkan Paket"}</span>
        </button>
      </div>
    </div>
  </div>
{/if}
