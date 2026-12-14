<script lang="ts">
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { mockApi } from "$lib/services/mock-api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ConsignmentRecord } from "../types";
  import { CheckCircle2, X } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";

  let {
    open = $bindable(false),
    consignment = null,
    onSuccess
  }: {
    open: boolean;
    consignment: ConsignmentRecord | null;
    onSuccess?: () => Promise<void> | void;
  } = $props();

  let ksnSettleSoldQty = $state(0);
  let ksnSettleReturnedQty = $state(0);
  let ksnSettleLostQty = $state(0);
  let ksnSettleDiscount = $state(0);
  let ksnSettleMethod = $state("KAS_KASIR");
  let ksnSettleNotes = $state("");
  let isSettlingKsn = $state(false);

  $effect(() => {
    if (open && consignment) {
      ksnSettleSoldQty = Number(consignment.unsettledSoldQty ?? 0);
      ksnSettleReturnedQty = 0;
      ksnSettleLostQty = 0;
      ksnSettleDiscount = 0;
      ksnSettleNotes = "";
      ksnSettleMethod = "KAS_KASIR";
    }
  });

  let ksnGrossPay = $derived(
    consignment
      ? Math.round((Number(ksnSettleSoldQty || 0) + Number(ksnSettleLostQty || 0)) * consignment.unitPrice)
      : 0
  );

  let ksnNetPay = $derived(
    Math.max(0, ksnGrossPay - Number(ksnSettleDiscount || 0))
  );

  async function handleConfirmSettleKsn() {
    if (!consignment) return;
    if (ksnSettleSoldQty <= 0 && ksnSettleReturnedQty <= 0 && ksnSettleLostQty <= 0) {
      alertStore.warning(
        "Belum Ada Qty Diproses",
        "Masukkan jumlah terjual yang disetor atau jumlah retur kembali ke vendor."
      );
      return;
    }

    isSettlingKsn = true;
    try {
      const res = await api.erp.settleConsignment(consignment.id, {
        soldQty: Number(ksnSettleSoldQty || 0),
        returnedQty: Number(ksnSettleReturnedQty || 0),
        lostQty: Number(ksnSettleLostQty || 0),
        discountAmount: Number(ksnSettleDiscount || 0),
        paymentMethod: ksnSettleMethod,
        notes: ksnSettleNotes.trim() || undefined,
        operator: authStore.user?.fullName || "Staf Keuangan"
      });
      if (res?.success) {
        mockApi.invalidateCache();
        await mockApi.ensureDataLoaded(consignment.branchId, true);
        alertStore.success(
          "Setor & Rekonsiliasi Berhasil",
          res.message || "Bagi hasil konsinyasi berhasil disetor dan tercatat di Keuangan."
        );
        open = false;
        if (onSuccess) await onSuccess();
      } else {
        alertStore.danger("Gagal Setor", res?.error || "Terjadi kesalahan sistem.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Setor Konsinyasi", err?.message || "Kesalahan jaringan.");
    } finally {
      isSettlingKsn = false;
    }
  }
</script>

{#if open && consignment}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="font-bold text-slate-900 flex items-center gap-2 text-sm">
          <CheckCircle2 class="w-5 h-5 text-emerald-600" />
          <span>Setor Bagi Hasil & Retur Konsinyasi</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="font-mono font-bold text-brand-blue">{consignment.receiptNumber}</span>
          <span class="font-mono text-[10px] text-slate-500">Batch: {consignment.batchNo || "-"}</span>
        </div>
        <div class="font-bold text-slate-900 text-sm">{consignment.supplierName}</div>
        <div class="text-slate-700 font-semibold">{consignment.productName}</div>
        <div class="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-center">
          <div>
            <div class="text-[10px] text-slate-400">Titip Awal</div>
            <div class="font-mono font-bold text-slate-700">{consignment.receivedQty}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Laku POS</div>
            <div class="font-mono font-bold text-emerald-700">{consignment.soldQty}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Belum Disetor</div>
            <div class="font-mono font-black text-brand-blue">{consignment.unsettledSoldQty ?? 0}</div>
          </div>
          <div>
            <div class="text-[10px] text-slate-400">Sisa Fisik</div>
            <div class="font-mono font-bold text-amber-600">{consignment.remainingQty}</div>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label for="ksn-settle-sold" class="font-bold text-slate-700 block mb-1">
            Qty Laku Disetor ({consignment.baseUnit || "Unit"})
          </label>
          <input
            id="ksn-settle-sold"
            type="number"
            min="0"
            max={consignment.unsettledSoldQty ?? 0}
            bind:value={ksnSettleSoldQty}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-emerald-700"
          />
          <div class="text-[10px] text-slate-400 mt-0.5">Maks: {consignment.unsettledSoldQty ?? 0} @ {formatRupiah(consignment.unitPrice)}</div>
        </div>
        <div>
          <div class="flex items-center justify-between mb-1">
            <label for="ksn-settle-ret" class="font-bold text-slate-700">Retur Sisa ke Vendor</label>
            {#if consignment.remainingQty > 0}
              <button
                type="button"
                onclick={() => (ksnSettleReturnedQty = consignment?.remainingQty || 0)}
                class="text-[10px] font-bold text-brand-blue hover:underline cursor-pointer"
              >
                Retur Semua ({consignment.remainingQty})
              </button>
            {/if}
          </div>
          <input
            id="ksn-settle-ret"
            type="number"
            min="0"
            max={consignment.remainingQty}
            bind:value={ksnSettleReturnedQty}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-amber-700"
          />
          <div class="text-[10px] text-slate-400 mt-0.5">Memotong stok sisa batch & kartu stok</div>
        </div>
        <div>
          <label for="ksn-settle-lost" class="font-bold text-slate-700 block mb-1">Qty Hilang / Susut</label>
          <input
            id="ksn-settle-lost"
            type="number"
            min="0"
            max={Math.max(0, consignment.remainingQty - ksnSettleReturnedQty)}
            bind:value={ksnSettleLostQty}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div>
          <label for="ksn-settle-disc" class="font-bold text-slate-700 block mb-1">Potongan / Komisi (Rp)</label>
          <input
            id="ksn-settle-disc"
            type="number"
            min="0"
            bind:value={ksnSettleDiscount}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
          />
        </div>
      </div>

      <div>
        <label for="ksn-method" class="font-bold text-slate-700 block mb-1">Metode Penyetoran / Akun Kas `/store/keuangan`</label>
        <Select
          id="ksn-method"
          bind:value={ksnSettleMethod}
          options={[
            "KAS_KASIR (Tunai Kas Operasional)",
            "TRANSFER_BANK (Transfer Rekening Vendor)"
          ]}
        />
      </div>

      <div>
        <label for="ksn-settle-notes" class="font-bold text-slate-700 block mb-1">Catatan Rekonsiliasi (Opsional)</label>
        <input
          id="ksn-settle-notes"
          type="text"
          bind:value={ksnSettleNotes}
          placeholder="Contoh: Setoran periode bulan ini + retur sisa ED dekat"
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
        />
      </div>

      <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
        <div>
          <div class="font-bold text-emerald-900">Total Disetor ke Vendor</div>
          <div class="text-[10px] text-emerald-700">
            {ksnNetPay > 0 ? "Otomatis dicatat sebagai kas keluar di /keuangan." : "Hanya penyesuaian/retur stok (tanpa pengeluaran kas)."}
          </div>
        </div>
        <div class="font-mono font-black text-base text-emerald-700">{formatRupiah(ksnNetPay)}</div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex justify-end gap-2">
        <button
          type="button"
          onclick={() => (open = false)}
          disabled={isSettlingKsn}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleConfirmSettleKsn}
          disabled={isSettlingKsn}
          class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
        >
          {isSettlingKsn ? "Memproses..." : "Konfirmasi Setor & Simpan"}
        </button>
      </div>
    </div>
  </div>
{/if}
