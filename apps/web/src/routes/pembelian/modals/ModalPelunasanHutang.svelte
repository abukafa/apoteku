<script lang="ts">
  import { CreditCard, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { api } from "$lib/services/api";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseInvoiceRecord } from "../types";

  let {
    open = $bindable(false),
    invoice,
    canPayDebt = true,
    onSuccess
  }: {
    open: boolean;
    invoice: PurchaseInvoiceRecord | null;
    canPayDebt?: boolean;
    onSuccess?: () => Promise<void>;
  } = $props();

  let paymentAmount = $state(0);
  let paymentMethod = $state("TRANSFER_BRI (Rekening Apotek BRI)");
  let isSubmitting = $state(false);

  $effect(() => {
    if (invoice) {
      paymentAmount = Math.max(0, invoice.totalAmount - invoice.paidAmount);
    }
  });

  async function handleSavePayment() {
    if (!canPayDebt) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses pelunasan hutang (finance:debt:pay).");
      return;
    }
    if (!invoice || paymentAmount <= 0) return;

    const rlNumber = `RLH-${String(Date.now()).slice(-6)}`;
    const today = new Date().toISOString().slice(0, 10);

    isSubmitting = true;
    try {
      const res = await api.finance.recordDebtPayment({
        purchaseInvoiceId: invoice.id,
        branchId: invoice.branchId || "1",
        amountPaid: Number(paymentAmount),
        paymentMethod,
        paymentDate: today,
        paymentNumber: rlNumber,
        paidBy: "Apoteker Pengelola Apotek (APA)"
      });

      if (res?.success) {
        alertStore.success("Pembayaran Berhasil", `Pembayaran hutang untuk Faktur ${invoice.invoiceNumber} berhasil dicatat.`);
        open = false;
        if (onSuccess) await onSuccess();
      } else {
        alertStore.danger("Gagal Membayar", res?.error || "Gagal mencatat pembayaran hutang.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal Membayar", err?.message || "Terjadi kesalahan jaringan.");
    } finally {
      isSubmitting = false;
    }
  }
</script>

{#if open && invoice}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <CreditCard class="w-5 h-5 text-brand-blue" />
          <span>Pembayaran Hutang PBF</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
          <div class="text-slate-500 text-[11px]">No. Faktur:</div>
          <div class="font-mono font-bold text-slate-900 text-sm">{invoice.invoiceNumber}</div>
          <div class="text-slate-700 font-semibold">{invoice.supplierName}</div>
          <div class="flex justify-between pt-2 border-t border-slate-200 font-bold">
            <span class="text-slate-500">Sisa Hutang:</span>
            <span class="text-brand-red-600 font-mono">
              {formatRupiah(invoice.totalAmount - invoice.paidAmount)}
            </span>
          </div>
        </div>

        <div>
          <label for="pay-method" class="font-bold text-slate-700 block mb-1">Metode Pembayaran</label>
          <Select
            id="pay-method"
            bind:value={paymentMethod}
            options={[
              "TRANSFER_BRI (Rekening Apotek BRI)",
              "TRANSFER_MANDIRI (Rekening Mandiri)",
              "BILYET_GIRO (Giro Jatuh Tempo)",
              "KAS_KASIR (Tunai Kas Operasional)"
            ]}
          />
        </div>

        <div>
          <label for="pay-amount" class="font-bold text-slate-700 block mb-1">Nominal Pembayaran (Rp)</label>
          <input
            id="pay-amount"
            type="number"
            bind:value={paymentAmount}
            max={invoice.totalAmount - invoice.paidAmount}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSavePayment}
          disabled={isSubmitting}
          class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {#if isSubmitting}
            <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            <span>Memproses...</span>
          {:else}
            <span>Konfirmasi Bayar</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}

