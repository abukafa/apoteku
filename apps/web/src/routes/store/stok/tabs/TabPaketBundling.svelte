<script lang="ts">
  import { Plus, Package, Edit3, Trash2, Lock } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import { formatRupiah } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import ModalTambahEditPaket from "../modals/ModalTambahEditPaket.svelte";

  let {
    bundles = [],
    products = [],
    selectedBranchId = "1",
    onRefresh
  }: {
    bundles: any[];
    products: any[];
    selectedBranchId?: string;
    onRefresh: () => Promise<void>;
  } = $props();

  let bundleSearchQuery = $state("");
  let showBundleModal = $state(false);
  let editingBundle = $state<any>(null);
  let bundleForm = $state({
    id: "",
    sku: "",
    barcode: "",
    name: "",
    salePrice: 0,
    rackLocation: "",
    indications: "",
    items: [] as any[]
  });

  let filteredBundles = $derived(
    bundles.filter((b) => {
      const q = bundleSearchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        b.sku.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        (b.barcode && b.barcode.toLowerCase().includes(q)) ||
        (b.indications && b.indications.toLowerCase().includes(q)) ||
        (b.items || []).some((it: any) => it.name.toLowerCase().includes(q))
      );
    })
  );

  function openNewBundleModal() {
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Pembuatan paket baru membutuhkan koneksi ke server.");
      return;
    }
    editingBundle = null;
    bundleForm = {
      id: "",
      sku: `PKT-${String(bundles.length + 1).padStart(3, "0")}`,
      barcode: "",
      name: "",
      salePrice: 0,
      rackLocation: "",
      indications: "",
      items: []
    };
    showBundleModal = true;
  }

  function openEditBundleModal(b: any) {
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Pengubahan paket bundling membutuhkan koneksi ke server.");
      return;
    }
    editingBundle = b;
    bundleForm = {
      id: b.id,
      sku: b.sku,
      barcode: b.barcode || "",
      name: b.name,
      salePrice: b.salePrice || 0,
      rackLocation: b.rackLocation || "",
      indications: b.indications || "",
      items: (b.items || []).map((it: any) => ({
        componentProductId: it.componentProductId,
        name: it.name,
        sku: it.sku,
        baseUnit: it.baseUnit,
        regularPrice: it.regularPrice || 0,
        buyPrice: it.buyPrice || 0,
        quantity: it.quantity || 1
      }))
    };
    showBundleModal = true;
  }

  async function handleSaveBundle() {
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Simpan paket bundling membutuhkan koneksi ke server.");
      return;
    }
    if (!bundleForm.sku.trim() || !bundleForm.name.trim()) {
      alertStore.warning("Validasi", "SKU dan Nama Paket wajib diisi.");
      return;
    }
    if (bundleForm.items.length === 0) {
      alertStore.warning("Validasi", "Paket harus memiliki minimal 1 obat komponen.");
      return;
    }
    try {
      const res = await api.erp.saveBundle({
        id: bundleForm.id || undefined,
        sku: bundleForm.sku.trim().toUpperCase(),
        barcode: bundleForm.barcode?.trim() || null,
        name: bundleForm.name.trim(),
        salePrice: Number(bundleForm.salePrice || 0),
        rackLocation: bundleForm.rackLocation?.trim() || null,
        indications: bundleForm.indications?.trim() || null,
        items: bundleForm.items.map((it) => ({
          componentProductId: it.componentProductId,
          quantity: it.quantity
        }))
      });

      if (res?.success) {
        alertStore.toast(res.message || "Paket berhasil disimpan", "success");
        showBundleModal = false;
        await onRefresh();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal menyimpan paket");
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  async function handleDeleteBundle(b: any) {
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Penghapusan paket bundling membutuhkan koneksi ke server.");
      return;
    }
    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus Paket Produk",
      message: `Apakah Anda yakin ingin menghapus paket produk "${b.name}"?`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal"
    });
    if (!confirmed) return;
    try {
      const res = await api.erp.deleteBundle(b.id);
      if (res?.success) {
        alertStore.toast("Paket berhasil dihapus", "success");
        await onRefresh();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal menghapus paket");
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }
</script>

<div class="space-y-4">
  <DataTable
    title="Paket & Bundling Produk"
    subtitle="Stok paket dihitung dari stok obat yang tersedia."
    totalCount={filteredBundles.length}
    bind:searchValue={bundleSearchQuery}
    searchPlaceholder="Cari nama paket, SKU, barcode, atau obat komponen..."
    emptyText="Belum ada data paket bundling produk."
  >
    {#snippet badgeContent()}
      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-purple-50 text-purple-700 border border-purple-100">
        {filteredBundles.length} Paket
      </span>
    {/snippet}

    {#snippet actions()}
      <button
        type="button"
        onclick={openNewBundleModal}
        disabled={!networkStore.effectiveOnline}
        title={networkStore.effectiveOnline ? "Buat Paket Bundling Baru" : "Membutuhkan koneksi online"}
        class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {#if !networkStore.effectiveOnline}
          <Lock class="w-3.5 h-3.5" />
        {:else}
          <Plus class="w-3.5 h-3.5" />
        {/if}
        <span>Buat Paket Baru</span>
      </button>
    {/snippet}

    {#snippet header()}
      <th class="py-3 px-4 text-left">SKU</th>
      <th class="py-3 px-4 text-left">Paket</th>
      <th class="py-3 px-4 text-left">Komponen Obat</th>
      <th class="py-3 px-4 text-right">Normal</th>
      <th class="py-3 px-4 text-right">Paket</th>
      <th class="py-3 px-4 text-center">Hemat</th>
      <th class="py-3 px-4 text-center">Stok</th>
      <th class="py-3 px-4 text-center">Aksi</th>
    {/snippet}

    {#snippet rows()}
      {#if filteredBundles.length === 0}
        <tr>
          <td colspan="8" class="py-12 text-center text-xs text-slate-400">
            <div class="flex flex-col items-center justify-center gap-2">
              <Package class="w-8 h-8 text-slate-300" />
              <span class="font-bold">Belum ada paket bundling yang didaftarkan</span>
              <p class="text-[11px] text-slate-400 max-w-sm">
                Buat paket hemat obat (misal Paket Flu, Paket Vitamin, Paket P3K) untuk meningkatkan transaksi keranjang kasir.
              </p>
            </div>
          </td>
        </tr>
      {:else}
        {#each filteredBundles as b}
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="py-3 px-4">
              <div class="font-mono font-bold text-xs text-purple-900 bg-purple-50 px-2 py-0.5 rounded border border-purple-100 inline-block">
                {b.sku}
              </div>
              {#if b.barcode}
                <div class="text-[10px] text-slate-400 font-mono mt-0.5">{b.barcode}</div>
              {/if}
            </td>
            <td class="py-3 px-4">
              <div class="font-bold text-slate-800 text-xs">{b.name}</div>
              {#if b.indications}
                <div class="text-[11px] text-slate-500 line-clamp-1">{b.indications}</div>
              {/if}
              {#if b.rackLocation}
                <span class="inline-block mt-0.5 text-[9px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                  Rak: {b.rackLocation}
                </span>
              {/if}
            </td>
            <td class="py-3 px-4">
              <div class="flex flex-wrap gap-1 max-w-xs">
                {#each b.items || [] as it}
                  <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] text-slate-700">
                    <strong class="text-slate-900">{it.quantity} {it.baseUnit}</strong> {it.name}
                  </span>
                {/each}
              </div>
            </td>
            <td class="py-3 px-4 text-right font-mono text-xs text-slate-500 line-through">
              {formatRupiah(b.totalRegularPrice)}
            </td>
            <td class="py-3 px-4 text-right font-mono font-bold text-xs text-purple-700">
              {formatRupiah(b.salePrice)}
            </td>
            <td class="py-3 px-4 text-center">
              {#if b.savingsAmount > 0}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Hemat {formatRupiah(b.savingsAmount)} ({b.savingsPercent}%)
                </span>
              {:else}
                <span class="text-[10px] text-slate-400">-</span>
              {/if}
            </td>
            <td class="py-3 px-4 text-center">
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold {b.availableStock > 0 ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}">
                {b.availableStock} Paket
              </span>
            </td>
            <td class="py-3 px-4 text-center">
              <div class="flex items-center justify-center gap-1">
                <button
                  type="button"
                  onclick={() => openEditBundleModal(b)}
                  disabled={!networkStore.effectiveOnline}
                  title={networkStore.effectiveOnline ? "Edit Paket" : "Membutuhkan koneksi online"}
                  class="p-1 rounded-lg text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Edit3 class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onclick={() => handleDeleteBundle(b)}
                  disabled={!networkStore.effectiveOnline}
                  title={networkStore.effectiveOnline ? "Hapus Paket" : "Membutuhkan koneksi online"}
                  class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
        {/each}
      {/if}
    {/snippet}
  </DataTable>
</div>

<!-- Modal Edit/Tambah Paket -->
<ModalTambahEditPaket
  bind:open={showBundleModal}
  {editingBundle}
  bind:bundleForm
  {products}
  onSave={handleSaveBundle}
/>
