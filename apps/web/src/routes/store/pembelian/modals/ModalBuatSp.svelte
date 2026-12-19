<script lang="ts">
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { formatPurchaseOrderNumber } from "@apoteku/core";
  import { detectLastOrderForSp, type LastOrderResult } from "../utils";
  import type { SpItemRow, PurchaseOrderRecord, PurchaseInvoiceRecord } from "../types";
  import { Printer, X, Store } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SearchableSelect from "$lib/components/ui/SearchableSelect.svelte";
  import SpItemsEditor from "../components/SpItemsEditor.svelte";

  let {
    open = $bindable(false),
    branches = [],
    suppliers = [],
    products = [],
    purchaseOrders = [],
    invoices = [],
    canCreatePO = true,
    defaultBranchId = "1",
    onSuccess
  }: {
    open: boolean;
    branches: any[];
    suppliers: any[];
    products: any[];
    purchaseOrders: PurchaseOrderRecord[];
    invoices: PurchaseInvoiceRecord[];
    canCreatePO?: boolean;
    defaultBranchId?: string;
    onSuccess?: () => Promise<void> | void;
  } = $props();

  let newSpForm = $state({
    branchId: authStore.user?.branchId || "1",
    orderType: "REGULER",
    supplierName: "",
    pharmacistName: tenantStore.current.pharmacistName,
    sipa: tenantStore.current.sipaNumber,
    items: [] as SpItemRow[]
  });

  let lastOrderInfo = $state<LastOrderResult | null>(null);
  let isLoadingLastOrder = $state(false);
  let isSubmitting = $state(false);

  let selectedSpItems = $derived(
    newSpForm.items.filter((it) => it.selected !== false)
  );

  let totalEstimatedSpAmount = $derived(
    selectedSpItems.reduce(
      (sum, it) => sum + Number(it.qty || 0) * Number(it.estimatedHna || 0),
      0
    )
  );

  function resolveBranchPharmacist(brId: string) {
    const br = branches.find((b) => b.id === brId);
    const names = Array.isArray(br?.pharmacistName)
      ? br.pharmacistName.filter(Boolean)
      : br?.pharmacistName
        ? [String(br.pharmacistName)]
        : [];
    const sipas = Array.isArray(br?.sipaNumber)
      ? br.sipaNumber.filter(Boolean)
      : br?.sipa
        ? [String(br.sipa)]
        : [];
    return {
      names,
      sipas,
      primaryName: names[0] || tenantStore.current.pharmacistName || "",
      primarySipa: sipas[0] || tenantStore.current.sipaNumber || ""
    };
  }

  let selectedBranchLegality = $derived(resolveBranchPharmacist(newSpForm.branchId));

  $effect(() => {
    if (open) {
      const branchToUse =
        defaultBranchId !== "ALL"
          ? defaultBranchId
          : authStore.user?.branchId || branches[0]?.id || "1";
      newSpForm.branchId = branchToUse;
      if (!newSpForm.supplierName && suppliers.length > 0) {
        newSpForm.supplierName = suppliers[0].name;
      }
      const leg = resolveBranchPharmacist(branchToUse);
      newSpForm.pharmacistName = leg.primaryName;
      newSpForm.sipa = leg.primarySipa;
      loadLastOrder(newSpForm.supplierName, newSpForm.branchId);
    }
  });

  async function loadLastOrder(supName: string, brId: string) {
    isLoadingLastOrder = true;
    try {
      const res = await detectLastOrderForSp(supName, brId, {
        suppliers,
        purchaseOrders,
        invoices,
        products,
        api
      });
      lastOrderInfo = res;
      if (res && res.rawItems.length > 0) {
        newSpForm.items = res.rawItems.map((it) => ({ ...it }));
      } else {
        newSpForm.items = [];
      }
    } finally {
      isLoadingLastOrder = false;
    }
  }

  function handleSpSupplierChange(val: string) {
    newSpForm.supplierName = val;
    loadLastOrder(val, newSpForm.branchId);
  }

  function handleSpBranchChange(val: string) {
    newSpForm.branchId = val;
    const leg = resolveBranchPharmacist(val);
    newSpForm.pharmacistName = leg.primaryName;
    newSpForm.sipa = leg.primarySipa;
    loadLastOrder(newSpForm.supplierName, val);
  }

  function reloadLastOrderItems() {
    if (!lastOrderInfo?.rawItems) return;
    newSpForm.items = lastOrderInfo.rawItems.map((it) => ({
      ...it,
      selected: true
    }));
    alertStore.toast("Daftar obat dikembalikan sesuai pesanan terakhir.", "info");
  }

  async function handleCreateSp() {
    if (!canCreatePO) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang membuat Surat Pesanan (purchase:order:create).");
      return;
    }
    if (selectedSpItems.length === 0) {
      alertStore.warning("Item SP Kosong", "Pilih atau centang minimal 1 obat yang akan dipesan pada Surat Pesanan.");
      return;
    }
    const currentYear = new Date().getFullYear();
    const existingYearPos = purchaseOrders.filter((p) => p.orderNumber && p.orderNumber.includes(String(currentYear)));
    const poNumber = formatPurchaseOrderNumber({
      type: newSpForm.orderType,
      branchCode: "HF",
      year: currentYear,
      sequence: existingYearPos.length + 1
    });
    const today = new Date().toISOString().slice(0, 10);
    const estimatedTotal = totalEstimatedSpAmount;

    const sup = suppliers.find((s) => s.name === newSpForm.supplierName);

    isSubmitting = true;
    try {
      const payload = {
        branchId: newSpForm.branchId,
        supplierId: sup?.id,
        supplierName: newSpForm.supplierName,
        orderType: newSpForm.orderType,
        poNumber,
        orderDate: today,
        totalAmount: estimatedTotal,
        items: selectedSpItems.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          qty: it.qty,
          estimatedHna: it.estimatedHna
        }))
      };

      const res = await api.erp.createPurchaseOrder(payload);

      if (res?.success) {
        const orderedCount = selectedSpItems.length;
        const orderedType = newSpForm.orderType;
        newSpForm.items = [];
        lastOrderInfo = null;
        open = false;
        const savedPoNumber = res?.data?.order?.poNumber || poNumber;
        alertStore.success(
          "Surat Pesanan Diterbitkan",
          `Surat Pesanan ${savedPoNumber} (${orderedType}) berisi ${orderedCount} obat berhasil disimpan ke database dan siap dicetak.`
        );
        if (onSuccess) await onSuccess();
      } else {
        alertStore.danger("Gagal Menerbitkan SP", res?.error || "Gagal menyimpan surat pesanan.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Menerbitkan SP", err?.message || "Terjadi kesalahan jaringan.");
    } finally {
      isSubmitting = false;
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
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto max-h-[92vh] overflow-y-auto scrollbar-minimalist">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <Printer class="w-5 h-5 text-brand-blue" />
          <span>Buat Surat Pesanan (SP) Resmi</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label for="sp-type" class="font-bold text-slate-700 block mb-1">Jenis Surat Pesanan</label>
          <Select
            id="sp-type"
            value={newSpForm.orderType}
            onchange={(val) => (newSpForm.orderType = val)}
            options={[
              { value: "REGULER", label: "SP REGULER (Obat Bebas & Keras)" },
              { value: "PREKURSOR", label: "SP PREKURSOR FARMASI" },
              { value: "OOT", label: "SP OBAT-OBAT TERTENTU (OOT)" },
              { value: "PSIKOTROPIKA", label: "SP PSIKOTROPIKA (Khusus Apoteker)" },
              { value: "KONSINYASI", label: "SP KONSINYASI (Pesanan Barang Titipan)" }
            ]}
          />
        </div>
        <div>
          {#if authStore.canSelectBranch}
            <label for="sp-branch" class="font-bold text-slate-700 block mb-1">Cabang Pemesan</label>
            <Select
              id="sp-branch"
              value={newSpForm.branchId}
              onchange={handleSpBranchChange}
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          {:else}
            <span class="font-bold text-slate-700 block mb-1">Cabang Pemesan</span>
            <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
              <Store class="w-4 h-4 text-brand-blue" />
              <span>{authStore.user?.branchName || branches.find((b) => b.id === newSpForm.branchId)?.name || "Cabang Utama"}</span>
            </div>
          {/if}
        </div>
        <div class="col-span-2">
          <label for="sp-target" class="font-bold text-slate-700 block mb-1">Distributor PBF Dituju</label>
          <SearchableSelect
            id="sp-target"
            variant="default"
            value={newSpForm.supplierName}
            onchange={handleSpSupplierChange}
            searchPlaceholder="Cari distributor PBF..."
            options={suppliers.map((s) => ({
              value: s.name,
              label: s.name,
              sublabel: `${s.code} • ${s.phone}`
            }))}
          />
        </div>
      </div>

      <!-- DAFTAR ITEM SP (MODULAR COMPONENT) -->
      <SpItemsEditor
        bind:items={newSpForm.items}
        {products}
        {lastOrderInfo}
        onReloadLastOrder={reloadLastOrderItems}
      />

      <div class="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-slate-600 text-xs space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <div class="font-bold text-brand-blue text-[11px]">Apoteker Penanggung Jawab Cabang:</div>
          {#if selectedBranchLegality.names.length > 1}
            <select
              class="bg-white border border-blue-200 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-slate-700"
              value={newSpForm.pharmacistName}
              onchange={(e) => {
                const idx = selectedBranchLegality.names.indexOf((e.currentTarget as HTMLSelectElement).value);
                if (idx >= 0) {
                  newSpForm.pharmacistName = selectedBranchLegality.names[idx];
                  newSpForm.sipa = selectedBranchLegality.sipas[idx] || selectedBranchLegality.sipas[0] || "";
                }
              }}
            >
              {#each selectedBranchLegality.names as name}
                <option value={name}>{name}</option>
              {/each}
            </select>
          {/if}
        </div>
        <div>Apoteker: <strong>{newSpForm.pharmacistName || "-"}</strong> • SIPA: <strong class="font-mono">{newSpForm.sipa || "-"}</strong></div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleCreateSp}
          disabled={isSubmitting || selectedSpItems.length === 0}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
        >
          {isSubmitting ? "Menerbitkan..." : "Terbitkan & Simpan SP"}
        </button>
      </div>
    </div>
  </div>
{/if}
