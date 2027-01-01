<script lang="ts">
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { formatRupiah } from "@apoteku/core";
  import { createPembelianProductSearch } from "../remoteProductSearch.svelte";
  import type { PurchaseOrderRecord, KsnItemRow } from "../types";
  import { Truck, X, Plus, Trash2 } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";

  let {
    open = $bindable(false),
    branches = [],
    suppliers = [],
    products = [],
    pendingPurchaseOrders = [],
    canReceiveInvoice = true,
    defaultBranchId = "1",
    onSuccess
  }: {
    open: boolean;
    branches: any[];
    suppliers: any[];
    products: any[];
    pendingPurchaseOrders: PurchaseOrderRecord[];
    canReceiveInvoice?: boolean;
    defaultBranchId?: string;
    onSuccess?: () => Promise<void> | void;
  } = $props();

  let isSavingKsn = $state(false);

  let newKsnForm = $state({
    branchId: authStore.user?.branchId || "1",
    poNumber: "NONE",
    purchaseOrderId: "",
    supplierName: "PT. Herbal Alam Sehat (Titipan)",
    receiptNumber: "",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
    items: [] as KsnItemRow[]
  });

  let sortedSuppliersForKsn = $derived(
    [...suppliers].sort((a, b) => Number(Boolean(b.isConsignment)) - Number(Boolean(a.isConsignment)))
  );

  const productSearch = createPembelianProductSearch(() => products);
  let sortedProductsForKsn = $derived(
    [...productSearch.products].sort((a, b) => Number(Boolean(b.isConsignment)) - Number(Boolean(a.isConsignment)))
  );

  $effect(() => {
    if (open) {
      const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
      newKsnForm.branchId =
        defaultBranchId !== "ALL" && defaultBranchId !== "1"
          ? defaultBranchId
          : authStore.user?.branchId || branches[0]?.id || "1";
      newKsnForm.receiptNumber = `KSN-HF-${dateTag.slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`;
      newKsnForm.date = new Date().toISOString().slice(0, 10);
      newKsnForm.notes = "";
      newKsnForm.poNumber = "NONE";
      newKsnForm.purchaseOrderId = "";

      const preferredSup = suppliers.find((s) => s.isConsignment) || suppliers[0];
      if (preferredSup) newKsnForm.supplierName = preferredSup.name;

      if (newKsnForm.items.length === 0) {
        const preferredProd = products.find((p) => p.isConsignment) || products[0];
        if (preferredProd) {
          const defaultUnitObj = preferredProd.units?.[0];
          const factor = Number(defaultUnitObj?.conversionFactor || 1);
          const buy = Math.round(Number(preferredProd.buyPrice || 1000) * factor);
          newKsnForm.items = [
            {
              productId: preferredProd.id,
              productName: preferredProd.name,
              unitName: defaultUnitObj?.unitName || preferredProd.baseUnit || "PCS",
              batchNo: `KSN-${dateTag}-01`,
              expiredDate: "2027-12-31",
              receivedQty: 10,
              unitPrice: buy,
              sellingPrice: Math.round(buy * 1.3)
            }
          ];
        }
      }
    }
  });

  async function selectSpForConsignment(sp: PurchaseOrderRecord) {
    newKsnForm.branchId = sp.branchId || newKsnForm.branchId;
    newKsnForm.poNumber = sp.orderNumber;
    newKsnForm.purchaseOrderId = sp.id;
    newKsnForm.supplierName = sp.supplierName;

    let itemsToLoad = sp.items || [];
    if (itemsToLoad.length === 0) {
      try {
        const detailRes = await api.erp.getPurchaseOrderById(sp.id);
        if (detailRes?.success && Array.isArray(detailRes.data?.items)) {
          itemsToLoad = detailRes.data.items;
        }
      } catch (_) {}
    }

    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    if (itemsToLoad.length > 0) {
      newKsnForm.items = itemsToLoad.map((it, idx) => {
        const remaining = it.qtyRemaining !== undefined ? it.qtyRemaining : (it.qtyOrdered ?? it.qty);
        const estHna = Number(it.estimatedHna || 0);
        return {
          poItemId: it.id,
          productId: it.productId,
          productName: it.productName,
          unitName: it.unit || "PCS",
          batchNo: `KSN-${dateTag}-0${idx + 1}`,
          expiredDate: "2027-12-31",
          receivedQty: Math.max(1, Number(remaining || 1)),
          unitPrice: estHna,
          sellingPrice: Math.round(estHna * 1.3)
        };
      });
    }
  }

  function addNewKsnItem() {
    const p = sortedProductsForKsn[0];
    const defaultUnitObj = p?.units?.[0];
    const factor = Number(defaultUnitObj?.conversionFactor || 1);
    const buy = Math.round(Number(p?.buyPrice || 1000) * factor);
    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    newKsnForm.items = [
      ...newKsnForm.items,
      {
        productId: p?.id || "",
        productName: p?.name || "",
        unitName: defaultUnitObj?.unitName || p?.baseUnit || "PCS",
        batchNo: `KSN-${dateTag}-${String(newKsnForm.items.length + 1).padStart(2, "0")}`,
        expiredDate: "2027-12-31",
        receivedQty: 1,
        unitPrice: buy,
        sellingPrice: Math.round(buy * 1.3)
      }
    ];
  }

  function removeKsnItem(index: number) {
    if (newKsnForm.items.length > 1) {
      newKsnForm.items = newKsnForm.items.filter((_, i) => i !== index);
    }
  }

  async function handleCreateConsignment() {
    if (!canReceiveInvoice) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mencatat titipan konsinyasi (purchase:invoice:receive).");
      return;
    }
    const validItems = newKsnForm.items.filter((it) => Number(it.receivedQty) > 0);
    if (validItems.length === 0) {
      alertStore.warning("Item Kosong", "Minimal 1 produk konsinyasi dengan Qty > 0 wajib diisi.");
      return;
    }

    const sup = suppliers.find((s) => s.name === newKsnForm.supplierName);
    isSavingKsn = true;
    try {
      const payload = {
        branchId: newKsnForm.branchId,
        supplierId: sup?.id,
        supplierName: newKsnForm.supplierName,
        purchaseOrderId: newKsnForm.purchaseOrderId || undefined,
        poNumber: newKsnForm.poNumber !== "NONE" ? newKsnForm.poNumber : undefined,
        receiptNumber: newKsnForm.receiptNumber.trim() || undefined,
        date: newKsnForm.date || new Date().toISOString().slice(0, 10),
        notes: newKsnForm.notes.trim() || undefined,
        items: validItems.map((it) => {
          const prod = products.find((p) => p.id === it.productId || p.name === it.productName);
          return {
            poItemId: it.poItemId,
            productId: prod?.id || it.productId,
            productName: it.productName,
            unitName: it.unitName,
            batchNo: it.batchNo,
            expiredDate: it.expiredDate,
            receivedQty: Number(it.receivedQty),
            unitPrice: Number(it.unitPrice),
            sellingPrice: Number(it.sellingPrice)
          };
        })
      };

      const res = await api.erp.createConsignment(payload);
      if (res?.success) {
        mockApi.invalidateCache();
        await mockApi.ensureDataLoaded(newKsnForm.branchId, true);
        open = false;
        alertStore.success(
          "Titipan Konsinyasi Diterima",
          res.message || "Penerimaan titipan konsinyasi berhasil disimpan & stok bertambah di POS."
        );
        if (onSuccess) await onSuccess();
      } else {
        alertStore.danger("Gagal Menyimpan", res?.error || "Gagal mencatat konsinyasi.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Mencatat Konsinyasi", err?.message || "Kesalahan jaringan.");
    } finally {
      isSavingKsn = false;
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] flex flex-col text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3 flex-shrink-0">
        <div class="font-bold text-slate-900 flex items-center gap-2 text-sm">
          <Truck class="w-5 h-5 text-purple-600" />
          <span>Terima Produk Konsinyasi (Titipan Vendor)</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto space-y-4 pr-1 scrollbar-minimalist">
        {#if pendingPurchaseOrders.length > 0}
          <div class="bg-purple-50/70 p-3 rounded-xl border border-purple-200 space-y-2">
            <div class="flex items-center justify-between font-bold text-purple-900">
              <span>SP Konsinyasi Menunggu Penerimaan ({pendingPurchaseOrders.length})</span>
              <span class="text-[10px] font-normal text-purple-700">Klik SP untuk mengisi form otomatis</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {#each pendingPurchaseOrders as sp}
                <button
                  type="button"
                  onclick={() => selectSpForConsignment(sp)}
                  class="p-2 rounded-xl border text-left transition-all cursor-pointer {newKsnForm.poNumber === sp.orderNumber ? 'bg-purple-700 text-white border-purple-700' : 'bg-white hover:bg-purple-50 border-purple-200 text-slate-800'}"
                >
                  <div class="font-mono font-bold text-xs">{sp.orderNumber}</div>
                  <div class="text-[11px] truncate">{sp.supplierName}</div>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
          <div class="sm:col-span-2">
            <label for="ksn-sup" class="font-bold text-slate-700 block mb-1">Vendor / Konsinyor</label>
            <SearchableSelect
              id="ksn-sup"
              variant="default"
              value={newKsnForm.supplierName}
              onchange={(val) => (newKsnForm.supplierName = val)}
              searchPlaceholder="Pilih atau cari supplier konsinyor..."
              options={sortedSuppliersForKsn.map((s) => ({
                value: s.name,
                label: s.name,
                sublabel: `${s.isConsignment ? "[Vendor Konsinyasi] • " : ""}${s.code} • ${s.phone || "-"}`
              }))}
            />
          </div>
          <div>
            <label for="ksn-receipt-no" class="font-bold text-slate-700 block mb-1">No. Tanda Terima</label>
            <input
              id="ksn-receipt-no"
              type="text"
              bind:value={newKsnForm.receiptNumber}
              placeholder="KSN-..."
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label for="ksn-date" class="font-bold text-slate-700 block mb-1">Tanggal Terima</label>
            <input
              id="ksn-date"
              type="date"
              bind:value={newKsnForm.date}
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          {#if authStore.canSelectBranch}
            <div class="sm:col-span-2">
              <label for="ksn-branch" class="font-bold text-slate-700 block mb-1">Cabang Penerima</label>
              <Select
                id="ksn-branch"
                value={newKsnForm.branchId}
                onchange={(val) => (newKsnForm.branchId = val)}
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
              />
            </div>
          {/if}
          <div class="sm:col-span-2">
            <label for="ksn-notes" class="font-bold text-slate-700 block mb-1">Catatan Titipan (Opsional)</label>
            <input
              id="ksn-notes"
              type="text"
              bind:value={newKsnForm.notes}
              placeholder="Misal: Titipan jatuh tempo cek bulanan"
              class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2"
            />
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <h4 class="font-bold text-slate-800 text-xs">Rincian Produk Titipan (Langsung Masuk Stok Jual POS)</h4>
            <button
              type="button"
              onclick={addNewKsnItem}
              class="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Tambah Produk</span>
            </button>
          </div>

          <div class="border border-slate-200 rounded-xl overflow-visible shadow-xs">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 text-[11px]">
                <tr>
                  <th class="py-2 px-3">Nama Produk</th>
                  <th class="py-2 px-2 w-28">Satuan</th>
                  <th class="py-2 px-2 w-28">Batch</th>
                  <th class="py-2 px-2 w-28">ED</th>
                  <th class="py-2 px-2 w-16 text-center">Qty</th>
                  <th class="py-2 px-2 w-28 text-right">Harga Setor</th>
                  <th class="py-2 px-2 w-28 text-right">Harga Jual</th>
                  <th class="py-2 px-2 w-10 text-center"></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                {#each newKsnForm.items as kItem, kIdx}
                  {@const selectedProd = products.find((p) => p.id === kItem.productId || p.name === kItem.productName)}
                  {@const unitOpts = selectedProd?.units?.length
                    ? selectedProd.units.map((u: any) => ({ value: u.unitName, label: `${u.unitName} (${u.conversionFactor})` }))
                    : [{ value: kItem.unitName || "PCS", label: kItem.unitName || "PCS" }]}
                  <tr>
                    <td class="p-2 max-w-44">
                      <SearchableSelect
                        id={`ksn-prod-${kIdx}`}
                        value={kItem.productName}
                        onchange={(val) => {
                          kItem.productName = val;
                          const p = productSearch.resolveAndRemember(val);
                          if (p) {
                            kItem.productId = p.id;
                            const u0 = p.units?.[0];
                            kItem.unitName = u0?.unitName || p.baseUnit || "PCS";
                            const factor = Number(u0?.conversionFactor || 1);
                            const buy = Math.round(Number(p.buyPrice || 1000) * factor);
                            kItem.unitPrice = buy;
                            kItem.sellingPrice = Math.round(buy * 1.3);
                          }
                        }}
                        onsearch={(q) => productSearch.search(q)}
                        loading={productSearch.isSearching}
                        variant="default"
                        size="sm"
                        searchPlaceholder="Cari nama obat, SKU, atau barcode..."
                        options={sortedProductsForKsn.map((p) => ({
                          value: p.name,
                          label: p.name,
                          sublabel: `${p.isConsignment ? "[Konsinyasi] • " : ""}${p.sku ? `SKU: ${p.sku} • ` : ""}${p.baseUnit} • Est. Beli: ${formatRupiah(p.buyPrice || 0)}`
                        }))}
                      />
                    </td>
                    <td class="p-2">
                      <Select
                        id={`ksn-unit-${kIdx}`}
                        size="sm"
                        value={kItem.unitName}
                        onchange={(val) => {
                          kItem.unitName = val;
                          const u = selectedProd?.units?.find((x: any) => x.unitName === val);
                          const factor = Number(u?.conversionFactor || 1);
                          const buy = Math.round(Number(selectedProd?.buyPrice || 1000) * factor);
                          kItem.unitPrice = buy;
                          kItem.sellingPrice = Math.round(buy * 1.3);
                        }}
                        options={unitOpts}
                      />
                    </td>
                    <td class="p-2 w-36">
                      <input
                        type="text"
                        bind:value={kItem.batchNo}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-[11px]"
                      />
                    </td>
                    <td class="p-2">
                      <input
                        type="date"
                        bind:value={kItem.expiredDate}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-[11px]"
                      />
                    </td>
                    <td class="p-2 w-24">
                      <input
                        type="number"
                        min="1"
                        bind:value={kItem.receivedQty}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono font-bold text-center"
                      />
                    </td>
                    <td class="p-2">
                      <input
                        type="number"
                        min="0"
                        bind:value={kItem.unitPrice}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-right"
                      />
                    </td>
                    <td class="p-2">
                      <input
                        type="number"
                        min="0"
                        bind:value={kItem.sellingPrice}
                        class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono font-bold text-right text-brand-blue"
                      />
                    </td>
                    <td class="p-2 text-center">
                      {#if newKsnForm.items.length > 1}
                        <button
                          type="button"
                          onclick={() => removeKsnItem(kIdx)}
                          class="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Hapus Baris"
                        >
                          <Trash2 class="w-3.5 h-3.5" />
                        </button>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-between flex-shrink-0">
        <div class="text-[11px] text-slate-500">
          Nilai Titipan: <strong class="font-mono text-slate-800">{formatRupiah(newKsnForm.items.reduce((a, b) => a + (Number(b.receivedQty || 0) * Number(b.unitPrice || 0)), 0))}</strong> (tidak masuk hutang PBF sampai terjual)
        </div>
        <div class="flex gap-2">
          <button
            type="button"
            onclick={() => (open = false)}
            disabled={isSavingKsn}
            class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleCreateConsignment}
            disabled={isSavingKsn}
            class="px-4 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            {isSavingKsn ? "Menyimpan..." : "Simpan Titipan & Tambah Stok"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
