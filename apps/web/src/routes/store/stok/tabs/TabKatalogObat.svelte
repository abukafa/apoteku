<script lang="ts">
  import { Package, Edit3, Trash2, Lock } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { compareTableValues, type SortDirection, type SortState } from "$lib/components/ui/DataTable.types";
  import { formatRupiah } from "@apoteku/core";
  import { getProductTotalStock } from "../utils";

  let {
    products = [],
    categories = [],
    canAdjust = false,
    onOpenEditProduct,
    onOpenOpname,
    onDeleteProduct,
    onViewStockCard
  }: {
    products: any[];
    categories: any[];
    canAdjust?: boolean;
    onOpenEditProduct: (p: any) => void;
    onOpenOpname: (productId: string) => void;
    onDeleteProduct: (p: any) => void;
    onViewStockCard: (productId: string) => void;
  } = $props();

  const PAGE_SIZE = 25;
  let catalogPage = $state(1);
  let searchQuery = $state("");
  let selectedCategory = $state("ALL");

  let filteredProducts = $derived(
    products.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.genericName && p.genericName.toLowerCase().includes(q));

      const matchCategory =
        selectedCategory === "ALL" || p.categoryId === selectedCategory;

      return matchSearch && matchCategory;
    })
  );

  let catalogSortKey = $state<string>("name");
  let catalogSortDirection = $state<SortDirection>("asc");

  function handleCatalogSort(state: SortState) {
    catalogSortKey = state.key;
    catalogSortDirection = state.direction;
    catalogPage = 1;
  }

  let sortedProducts = $derived.by(() => {
    if (!catalogSortKey || !catalogSortDirection) return filteredProducts;
    const copy = [...filteredProducts];
    return copy.sort((a, b) => {
      let valA: any;
      let valB: any;
      let type: "string" | "number" = "string";

      switch (catalogSortKey) {
        case "name":
          valA = a.name;
          valB = b.name;
          break;
        case "sku":
          valA = a.sku;
          valB = b.sku;
          break;
        case "drugClass":
          valA = a.drugClass;
          valB = b.drugClass;
          break;
        case "totalStock":
          valA = getProductTotalStock(a);
          valB = getProductTotalStock(b);
          type = "number";
          break;
        case "generalPrice":
          valA = a.units?.[0]?.prices?.general || 0;
          valB = b.units?.[0]?.prices?.general || 0;
          type = "number";
          break;
        case "prescriptionPrice":
          valA = a.units?.[0]?.prices?.prescription || 0;
          valB = b.units?.[0]?.prices?.prescription || 0;
          type = "number";
          break;
        default:
          valA = a[catalogSortKey];
          valB = b[catalogSortKey];
      }
      return compareTableValues(valA, valB, catalogSortDirection, type);
    });
  });

  let catalogTotalPages = $derived(Math.max(1, Math.ceil(sortedProducts.length / PAGE_SIZE)));
  let paginatedProducts = $derived(
    sortedProducts.slice((catalogPage - 1) * PAGE_SIZE, catalogPage * PAGE_SIZE)
  );
</script>

<DataTable
  title="Katalog Obat & Stok"
  subtitle="Monitoring stok fisik, satuan, dan harga"
  searchPlaceholder="Cari nama obat, kandungan aktif, SKU, atau scan barcode..."
  bind:searchValue={searchQuery}
  totalCount={filteredProducts.length}
  currentPage={catalogPage}
  totalPages={catalogTotalPages}
  pageSize={PAGE_SIZE}
  onPageChange={(p) => (catalogPage = p)}
  emptyText="Tidak ada obat yang cocok dengan kriteria pencarian / golongan."
  emptyIcon={Package}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <Package class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Katalog Obat & Stok</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {filteredProducts.length} Produk
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Monitoring stok fisik, satuan, dan harga</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <Select
      bind:value={selectedCategory}
      onchange={() => (catalogPage = 1)}
      size="sm"
      align="right"
      options={[
        { value: "ALL", label: "Semua Golongan" },
        ...categories.map((cat) => ({
          value: cat.id,
          label: cat.name
        }))
      ]}
    />
  {/snippet}

  {#snippet header()}
    <SortableTh key="name" label="Produk" sortKey={catalogSortKey} sortDirection={catalogSortDirection} onsort={handleCatalogSort} />
    <SortableTh key="sku" label="SKU" sortKey={catalogSortKey} sortDirection={catalogSortDirection} onsort={handleCatalogSort} />
    <SortableTh key="drugClass" label="Golongan" sortKey={catalogSortKey} sortDirection={catalogSortDirection} onsort={handleCatalogSort} />
    <th class="py-3 px-4 text-center">Satuan</th>
    <SortableTh key="totalStock" label="Stok Fisik" align="right" dataType="number" sortKey={catalogSortKey} sortDirection={catalogSortDirection} onsort={handleCatalogSort} />
    <SortableTh key="generalPrice" label="Umum (Rp)" align="right" dataType="currency" sortKey={catalogSortKey} sortDirection={catalogSortDirection} onsort={handleCatalogSort} />
    <SortableTh key="prescriptionPrice" label="Resep (Rp)" align="right" dataType="currency" sortKey={catalogSortKey} sortDirection={catalogSortDirection} onsort={handleCatalogSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each paginatedProducts as p}
      {@const totalStock = getProductTotalStock(p)}
      {@const generalPrice = p.units?.[0]?.prices?.general || 0}
      {@const prescriptionPrice = p.units?.[0]?.prices?.prescription || 0}
      <tr class="hover:bg-blue-50/40 transition-colors group">
        <td class="py-3.5 px-4">
          <div class="font-bold text-slate-900 group-hover:text-brand-blue transition-colors flex items-center gap-1.5 flex-wrap">
            <span>{p.name}</span>
            {#if p.isConsignment}
              <span class="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 font-bold text-[10px]">
                KONSINYASI
              </span>
            {/if}
          </div>
          <div class="text-[11px] text-slate-400 font-normal">
            {p.genericName || p.manufacturer}
          </div>
        </td>
        <td class="py-3.5 px-4 font-mono text-[11px] text-slate-500">
          <div>{p.sku}</div>
          <div class="text-[10px] text-slate-400">{p.barcode}</div>
        </td>
        <td class="py-3.5 px-4">
          <Badge
            type={
              p.drugClass === "ETHICAL"
                ? "KERAS"
                : p.drugClass === "LIMITED_OTC"
                  ? "BEBAS_TERBATAS"
                  : p.drugClass === "PSYCHOTROPIC"
                    ? "PSIKOTROPIKA"
                    : p.drugClass === "NARCOTICS"
                      ? "NARKOTIKA"
                      : "BEBAS"
            }
          />
        </td>
        <td class="py-3.5 px-4 text-center">
          <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
            {p.baseUnit}
          </span>
          {#if p.units?.length > 1}
            <span class="block text-[10px] text-slate-400 mt-0.5">
              {p.units.length} satuan
            </span>
          {/if}
        </td>
        <td class="py-3.5 px-4 text-right">
          <span class="font-black text-sm {totalStock < 0 ? 'text-rose-600 font-extrabold' : totalStock < 50 ? 'text-brand-red-600' : 'text-slate-800'}">
            {totalStock}
          </span>
          {#if totalStock < 0}
            <span class="text-[9px] text-rose-600 font-bold block uppercase tracking-tight">
              Stok Minus (Rekon)
            </span>
          {:else}
            <span class="text-[10px] text-slate-400 block">
              {p.batches?.length || 0} batch
            </span>
          {/if}
        </td>
        <td class="py-3.5 px-4 text-right font-bold text-slate-800 font-mono">
          {formatRupiah(generalPrice)}
        </td>
        <td class="py-3.5 px-4 text-right font-bold text-blue-700 font-mono">
          {formatRupiah(prescriptionPrice)}
        </td>
        <td class="py-3.5 px-4 text-center">
          <div class="inline-flex items-center gap-1.5">
            {#if canAdjust}
              <button
                type="button"
                onclick={() => onOpenOpname(p.id)}
                disabled={!networkStore.effectiveOnline}
                title={networkStore.effectiveOnline
                  ? "Adjust langsung saldo fisik & buku besar obat ini (COMMITTED)"
                  : "Penyesuaian stok membutuhkan koneksi online"}
                class="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50/70 hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed text-amber-900 text-[11px] font-bold transition-all shadow-2xs cursor-pointer"
              >
                Adjust
              </button>
            {/if}
            <button
              type="button"
              onclick={() => onOpenEditProduct(p)}
              disabled={!networkStore.effectiveOnline}
              title={networkStore.effectiveOnline ? "Edit Master Obat & Harga" : "Edit Master Obat membutuhkan koneksi online"}
              class="p-1.5 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
              aria-label="Edit {p.name}"
            >
              <Edit3 class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onclick={() => onDeleteProduct(p)}
              disabled={!networkStore.effectiveOnline}
              title={networkStore.effectiveOnline ? "Hapus / Nonaktifkan Obat" : "Hapus Obat membutuhkan koneksi online"}
              class="p-1.5 rounded-lg border border-slate-200 hover:border-rose-300 hover:bg-rose-50 disabled:opacity-45 disabled:cursor-not-allowed text-slate-400 hover:text-rose-600 transition-all cursor-pointer"
              aria-label="Hapus {p.name}"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onclick={() => onViewStockCard(p.id)}
              title={networkStore.effectiveOnline ? "Lihat buku besar mutasi keluar/masuk obat ini" : "Kartu Stok membutuhkan koneksi online"}
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-brand-blue hover:bg-blue-50 text-slate-600 hover:text-brand-blue text-[11px] font-bold transition-all cursor-pointer {!networkStore.effectiveOnline ? 'opacity-55' : ''}"
            >
              {#if !networkStore.effectiveOnline}
                <Lock class="w-3 h-3 text-amber-500" />
              {/if}
              <span>Kartu Stok</span>
            </button>
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
