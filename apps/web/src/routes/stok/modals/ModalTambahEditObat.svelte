<script lang="ts">
  import { Package, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import ProductUnitsEditor from "../components/ProductUnitsEditor.svelte";
  import ProductInitialBatchFields from "../components/ProductInitialBatchFields.svelte";
  import type { FormProductUnit } from "../types";
  import { initUnitMargins, buildProductUnitsPayload } from "../utils";

  let {
    open = $bindable(false),
    editingProductId = null,
    product = null,
    categories = [],
    selectedBranchId = "1",
    onSuccess
  }: {
    open?: boolean;
    editingProductId?: string | null;
    product?: any | null;
    categories: any[];
    selectedBranchId: string;
    onSuccess: (savedProduct: any, isEdit: boolean) => Promise<void>;
  } = $props();

  let isSavingProduct = $state(false);

  let formProdName = $state("");
  let formProdGeneric = $state("");
  let formProdManufacturer = $state("");
  let formProdSku = $state("");
  let formProdBarcode = $state("");
  let formProdCategoryId = $state("cat-otc");
  let formProdDrugClass = $state<"OTC" | "LIMITED_OTC" | "ETHICAL" | "PSYCHOTROPIC" | "NARCOTICS">("OTC");
  let formProdBaseUnit = $state("TABLET");
  let formProdPriceGeneral = $state(1500);
  let formProdPriceResep = $state(1800);
  let formProdPriceMember = $state(1400);
  let formProdPriceWholesale = $state(1300);

  let formProdInitialBatch = $state("BATCH25A01");
  let formProdInitialExpiry = $state("2028-12-31");
  let formProdInitialStock = $state(100);
  let formProdBuyPrice = $state(1000);
  let formProdIsConsignment = $state(false);
  let formProdUnits = $state<FormProductUnit[]>([]);

  $effect(() => {
    if (open) {
      if (editingProductId && product) {
        formProdName = product.name || "";
        formProdGeneric = product.genericName || "";
        formProdManufacturer = product.manufacturer || "";
        formProdSku = product.sku || "";
        formProdBarcode = product.barcode || "";
        formProdCategoryId = product.categoryId || categories[0]?.id || "cat-otc";
        formProdDrugClass = product.drugClass || "OTC";
        formProdBaseUnit = product.baseUnit || "TABLET";
        formProdPriceGeneral = product.units?.[0]?.prices?.general || 1000;
        formProdPriceResep = product.units?.[0]?.prices?.prescription || 1000;
        formProdPriceMember = product.units?.[0]?.prices?.member || Math.round(formProdPriceGeneral * 0.95);
        formProdPriceWholesale = product.units?.[0]?.prices?.wholesale || 900;
        formProdInitialBatch = product.batches?.[0]?.batchNumber || "BATCH-01";
        formProdInitialExpiry = product.batches?.[0]?.expiryDate || "2027-12-31";
        formProdInitialStock = (product.batches || []).reduce((acc: number, b: any) => acc + (Number(b.stock) || 0), 0);
        const refBaseBuy = Number(product.referenceBuyPriceBase || product.batches?.[0]?.buyPrice || 0);
        formProdBuyPrice = Math.round(refBaseBuy);
        formProdIsConsignment = Boolean(product.isConsignment);

        if (product.units && Array.isArray(product.units) && product.units.length > 0) {
          formProdUnits = product.units.map((u: any, idx: number) => {
            const factor = Number(u.multiplier ?? u.conversionFactor ?? 1);
            const unitName = String(u.unit || u.unitName || (idx === 0 ? product.baseUnit : "STRIP")).toUpperCase();
            const isDefPurchase =
              u.isPurchaseUnit !== undefined
                ? Boolean(u.isPurchaseUnit)
                : product.defaultPurchaseUnit
                  ? unitName === String(product.defaultPurchaseUnit).toUpperCase()
                  : idx === product.units.length - 1;
            const buy = Math.round(Number(u.buyPrice ?? refBaseBuy * factor));
            const gen = Math.round(Number(u.prices?.general ?? u.salePriceGeneral ?? 0));
            const resep = Math.round(Number(u.prices?.prescription ?? u.salePriceResep ?? 0));
            const member = Math.round(Number(u.prices?.member ?? u.salePriceMember ?? (gen > 0 ? Math.round(gen * 0.95) : 0)));
            const grosir = Math.round(Number(u.prices?.wholesale ?? u.salePriceGrosir ?? 0));

            const unitObj: FormProductUnit = {
              unitName,
              conversionFactor: factor,
              buyPrice: buy,
              salePriceGeneral: gen,
              salePriceResep: resep,
              salePriceMember: member,
              salePriceGrosir: grosir,
              isBaseUnit: idx === 0 || factor === 1,
              isSellable: u.isSellable !== false,
              isPurchaseUnit: isDefPurchase
            };
            initUnitMargins(unitObj);
            return unitObj;
          });
        } else {
          const defaultUnit: FormProductUnit = {
            unitName: formProdBaseUnit,
            conversionFactor: 1,
            buyPrice: formProdBuyPrice,
            salePriceGeneral: formProdPriceGeneral,
            salePriceResep: formProdPriceResep,
            salePriceMember: formProdPriceMember,
            salePriceGrosir: formProdPriceWholesale,
            isBaseUnit: true,
            isSellable: true,
            isPurchaseUnit: true
          };
          initUnitMargins(defaultUnit);
          formProdUnits = [defaultUnit];
        }
      } else {
        formProdName = "";
        formProdGeneric = "";
        formProdManufacturer = "";
        formProdSku = `MED-${Math.floor(1000 + Math.random() * 9000)}`;
        formProdBarcode = `8999900${Math.floor(100000 + Math.random() * 900000)}`;
        formProdCategoryId = categories[0]?.id || "cat-otc";
        formProdDrugClass = "OTC";
        formProdBaseUnit = "TABLET";
        formProdPriceGeneral = 1500;
        formProdPriceResep = 1800;
        formProdPriceMember = 1400;
        formProdPriceWholesale = 1300;
        formProdInitialBatch = "BATCH25A01";
        formProdInitialExpiry = "2028-12-31";
        formProdInitialStock = 100;
        formProdBuyPrice = 1000;
        formProdIsConsignment = false;

        const defaultUnit: FormProductUnit = {
          unitName: "TABLET",
          conversionFactor: 1,
          buyPrice: 1000,
          salePriceGeneral: 1500,
          salePriceResep: 1800,
          salePriceMember: 1400,
          salePriceGrosir: 1300,
          isBaseUnit: true,
          isSellable: true,
          isPurchaseUnit: true
        };
        initUnitMargins(defaultUnit);
        formProdUnits = [defaultUnit];
      }
    }
  });

  async function saveProductForm() {
    if (!formProdName.trim()) {
      alertStore.danger("Data Tidak Lengkap", "Nama obat wajib diisi.");
      return;
    }

    if (!formProdUnits || formProdUnits.length === 0) {
      alertStore.danger("Satuan Kosong", "Minimal harus ada 1 satuan dasar terkecil.");
      return;
    }

    const seenNames = new Set<string>();
    const seenFactors = new Set<number>();
    for (let idx = 0; idx < formProdUnits.length; idx++) {
      const u = formProdUnits[idx];
      const unitUpper = (u.unitName || "").trim().toUpperCase();
      if (!unitUpper) {
        alertStore.danger("Nama Satuan Kosong", `Satuan baris ke-${idx + 1} belum memiliki nama kemasan.`);
        return;
      }
      if (seenNames.has(unitUpper)) {
        alertStore.danger("Nama Satuan Kembar", `Satuan kemasan "${unitUpper}" tercatat lebih dari satu kali.`);
        return;
      }
      seenNames.add(unitUpper);

      const factor = idx === 0 ? 1 : Number(u.conversionFactor || 0);
      if (idx > 0 && (!Number.isFinite(factor) || factor <= 1)) {
        alertStore.danger(
          "Konversi Tidak Valid",
          `Satuan kemasan "${unitUpper}" harus memiliki konversi lebih dari 1 ${formProdUnits[0].unitName}.`
        );
        return;
      }
      const facKey = Math.round(factor * 10000);
      if (seenFactors.has(facKey)) {
        alertStore.danger(
          "Faktor Konversi Kembar",
          `Terdapat dua satuan dengan isi konversi yang sama (${factor} ${formProdUnits[0].unitName}). Hapus salah satu.`
        );
        return;
      }
      seenFactors.add(facKey);
    }

    formProdBaseUnit = formProdUnits[0].unitName.trim().toUpperCase();
    formProdPriceGeneral = Math.round(formProdUnits[0].salePriceGeneral || 0);
    formProdPriceResep = Math.round(formProdUnits[0].salePriceResep || 0);
    formProdPriceMember = Math.round(formProdUnits[0].salePriceMember || 0);
    formProdPriceWholesale = Math.round(formProdUnits[0].salePriceGrosir || 0);
    formProdBuyPrice = Math.max(0, Math.round(Number(formProdUnits[0].buyPrice ?? formProdBuyPrice) || 0));

    const { unitsPayload, primaryPurchaseUnit, mappedUnitsForMemory } = buildProductUnitsPayload(formProdUnits);

    isSavingProduct = true;
    try {
      const categoryName = categories.find((c) => c.id === formProdCategoryId)?.name || "Obat Bebas";

      if (editingProductId) {
        const payload = {
          name: formProdName.trim(),
          genericName: formProdGeneric.trim(),
          manufacturer: formProdManufacturer.trim(),
          sku: formProdSku.trim(),
          barcode: formProdBarcode.trim(),
          categoryId: formProdCategoryId,
          drugClass: formProdDrugClass,
          baseUnit: formProdBaseUnit,
          defaultPurchaseUnit: primaryPurchaseUnit,
          referenceBuyPriceBase: Number(formProdBuyPrice) || 0,
          unitPrices: {
            general: Number(formProdPriceGeneral) || 0,
            prescription: Number(formProdPriceResep) || 0,
            member: Number(formProdPriceMember) || 0,
            wholesale: Number(formProdPriceWholesale) || 0
          },
          units: unitsPayload,
          buyPrice: Number(formProdBuyPrice) || 0,
          isConsignment: formProdIsConsignment
        };

        const updateRes = await api.products.update(editingProductId, payload);
        if (updateRes && updateRes.success === false) {
          alertStore.danger("Gagal Menyimpan Perubahan", updateRes.error || "Validasi server gagal.");
          return;
        }

        const updatedProd = {
          ...(product || {}),
          id: editingProductId,
          name: formProdName.trim(),
          genericName: formProdGeneric.trim(),
          manufacturer: formProdManufacturer.trim(),
          sku: formProdSku.trim(),
          barcode: formProdBarcode.trim(),
          categoryId: formProdCategoryId,
          categoryName,
          drugClass: formProdDrugClass,
          baseUnit: formProdBaseUnit,
          defaultPurchaseUnit: primaryPurchaseUnit,
          referenceBuyPriceBase: Number(formProdBuyPrice) || 0,
          isConsignment: formProdIsConsignment,
          units: mappedUnitsForMemory
        };

        await onSuccess(updatedProd, true);
        open = false;
      } else {
        const newProdId = `prod-${Date.now()}`;
        const newBatchId = `batch-${Date.now()}`;
        const initStock = Math.max(0, Number(formProdInitialStock) || 0);
        const buyPrice = Math.max(0, Number(formProdBuyPrice) || 500);

        const payload = {
          sku: formProdSku.trim() || "000999",
          barcode: formProdBarcode.trim() || `8999900${Math.floor(100000 + Math.random() * 900000)}`,
          name: formProdName.trim(),
          genericName: formProdGeneric.trim() || formProdName.trim(),
          drugClass: formProdDrugClass,
          baseUnit: formProdBaseUnit,
          defaultPurchaseUnit: primaryPurchaseUnit,
          referenceBuyPriceBase: Number(formProdBuyPrice) || 0,
          unitPrices: {
            general: Number(formProdPriceGeneral) || 0,
            prescription: Number(formProdPriceResep) || 0,
            member: Number(formProdPriceMember) || 0,
            wholesale: Number(formProdPriceWholesale) || 0
          },
          units: unitsPayload,
          initialBatch: formProdInitialBatch.trim() || "BCH26A01",
          initialExpiry: formProdInitialExpiry || "2028-01-01",
          initialStock: initStock,
          buyPrice,
          branchId: selectedBranchId,
          isConsignment: formProdIsConsignment
        };

        const res = await api.products.create(payload);
        if (res && res.success === false) {
          alertStore.danger("Gagal Menambahkan Produk", res.error || "Validasi server gagal.");
          return;
        }

        const newProduct = {
          id: res?.data?.id || newProdId,
          sku: payload.sku,
          barcode: payload.barcode,
          name: payload.name,
          genericName: payload.genericName,
          categoryId: formProdCategoryId,
          categoryName,
          drugClass: formProdDrugClass,
          requiresPrescription: formProdDrugClass === "ETHICAL" || formProdDrugClass === "PSYCHOTROPIC" || formProdDrugClass === "NARCOTICS",
          isConsignment: formProdIsConsignment,
          manufacturer: formProdManufacturer.trim() || "PBF Umum",
          description: "Produk baru ditambahkan dari katalog master.",
          indication: "-",
          dosage: "Gunakan sesuai petunjuk",
          baseUnit: formProdBaseUnit,
          defaultPurchaseUnit: primaryPurchaseUnit,
          referenceBuyPriceBase: Number(formProdBuyPrice) || 0,
          units: mappedUnitsForMemory,
          batches: [
            {
              id: newBatchId,
              batchNumber: payload.initialBatch,
              branchId: selectedBranchId,
              expiryDate: payload.initialExpiry,
              stock: initStock,
              buyPrice
            }
          ]
        };

        await onSuccess(newProduct, false);
        open = false;
      }
    } catch (e: any) {
      alertStore.danger("Terjadi Kesalahan", e?.message || "Gagal memproses master produk.");
    } finally {
      isSavingProduct = false;
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto scrollbar-minimalist w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Package class="w-5 h-5 text-brand-blue" />
          <span>{editingProductId ? "Edit Master Obat & Multi-Satuan" : "Tambah Katalog Obat Baru"}</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="col-span-2">
          <label for="prod-name" class="font-bold text-slate-700 block mb-1">Nama Obat / Barang</label>
          <input
            id="prod-name"
            type="text"
            bind:value={formProdName}
            placeholder="Contoh: Paracetamol 500 mg (Mersifarma)"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
          />
        </div>
        <div>
          <label for="prod-generic" class="font-bold text-slate-700 block mb-1">Zat Aktif / Generik</label>
          <input
            id="prod-generic"
            type="text"
            bind:value={formProdGeneric}
            placeholder="Paracetamol 500mg"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
        <div>
          <label for="prod-manufacturer" class="font-bold text-slate-700 block mb-1">Pabrik / Produsen</label>
          <input
            id="prod-manufacturer"
            type="text"
            bind:value={formProdManufacturer}
            placeholder="PT. Kimia Farma"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          />
        </div>
        <div>
          <label for="prod-sku" class="font-bold text-slate-700 block mb-1">SKU / Kode Obat</label>
          <input
            id="prod-sku"
            type="text"
            bind:value={formProdSku}
            placeholder="000123"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div>
          <label for="prod-barcode" class="font-bold text-slate-700 block mb-1">Barcode EAN-13</label>
          <input
            id="prod-barcode"
            type="text"
            bind:value={formProdBarcode}
            placeholder="8999900000001"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label for="prod-category" class="font-bold text-slate-700 block mb-1">Golongan Obat (BPOM)</label>
          <Select
            id="prod-category"
            bind:value={formProdDrugClass}
            options={[
              { value: "OTC", label: "Obat Bebas (Hijau)" },
              { value: "LIMITED_OTC", label: "Obat Bebas Terbatas (Biru)" },
              { value: "ETHICAL", label: "Obat Keras (Merah K)" },
              { value: "PSYCHOTROPIC", label: "Psikotropika" },
              { value: "NARCOTICS", label: "Narkotika" }
            ]}
          />
        </div>
        <div class="col-span-2 sm:col-span-1 flex items-center pt-4">
          <label for="prod-consignment" class="w-full bg-purple-50/70 border border-purple-200 rounded-xl p-2.5 flex items-start gap-2 cursor-pointer select-none">
            <input
              id="prod-consignment"
              type="checkbox"
              bind:checked={formProdIsConsignment}
              class="w-4 h-4 rounded text-purple-600 mt-0.5"
            />
            <div>
              <div class="font-bold text-purple-900 text-xs">Produk Konsinyasi (Titipan Vendor)</div>
              <div class="text-[10px] text-purple-700">Tandai sebagai barang titip jual dari supplier.</div>
            </div>
          </label>
        </div>

        <!-- SEKSI MULTI-SATUAN (product_units) -->
        <ProductUnitsEditor bind:units={formProdUnits} baseUnit={formProdBaseUnit} />

        {#if !editingProductId}
          <ProductInitialBatchFields
            bind:initialBatch={formProdInitialBatch}
            bind:initialExpiry={formProdInitialExpiry}
            bind:initialStock={formProdInitialStock}
            bind:buyPrice={formProdBuyPrice}
            baseUnit={formProdUnits[0]?.unitName || formProdBaseUnit}
          />
        {/if}
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (open = false)}
          disabled={isSavingProduct}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={saveProductForm}
          disabled={isSavingProduct}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if isSavingProduct}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Menyimpan...</span>
          {:else}
            <span>{editingProductId ? "Simpan Perubahan" : "Simpan Produk Baru"}</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
