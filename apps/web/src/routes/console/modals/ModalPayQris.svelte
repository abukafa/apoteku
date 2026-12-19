<script lang="ts">
  import QRCode from "qrcode";
  import { Copy, CheckCircle2, QrCode } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  interface Props {
    open: boolean;
    invoiceNo: string;
    amount: number;
    merchantName: string;
    dynamicQris: string | null;
    qrisConfigured: boolean;
    canConfirmPayment: boolean;
    isConfirming: boolean;
    onClose: () => void;
    onConfirmPayment: () => void;
  }

  let {
    open,
    invoiceNo,
    amount,
    merchantName,
    dynamicQris,
    qrisConfigured,
    canConfirmPayment,
    isConfirming,
    onClose,
    onConfirmPayment
  }: Props = $props();

  let qrDataUrl = $state<string>("");

  $effect(() => {
    if (open && dynamicQris) {
      QRCode.toDataURL(dynamicQris, { width: 260, margin: 2 })
        .then((url) => (qrDataUrl = url))
        .catch(() => (qrDataUrl = ""));
    } else {
      qrDataUrl = "";
    }
  });

  async function copyQris() {
    if (!dynamicQris) return;
    await navigator.clipboard.writeText(dynamicQris);
    alertStore.success("Tersalin", "String QRIS Dinamis disalin ke clipboard.");
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <QrCode class="w-4 h-4 text-indigo-600" />
          <h3 class="text-sm font-bold text-slate-900">Pembayaran QRIS Dinamis</h3>
        </div>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm">✕</button>
      </div>

      <div class="p-5 text-center space-y-3 text-xs">
        <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
          <div class="text-[11px] text-slate-500">Merchant: <strong>{merchantName}</strong></div>
          <div class="text-xl font-bold text-slate-900 mt-1">{formatRupiah(amount)}</div>
          <div class="text-[11px] font-mono text-indigo-600 mt-0.5">{invoiceNo}</div>
        </div>

        {#if qrisConfigured && qrDataUrl}
          <div class="flex justify-center py-2">
            <img
              src={qrDataUrl}
              alt="QRIS Dinamis Apoteku"
              class="w-56 h-56 rounded-xl border border-slate-200 p-2 bg-white shadow-sm"
            />
          </div>
          <p class="text-[11px] text-slate-500">
            Scan QRIS di atas menggunakan GoPay, OVO, DANA, ShopeePay, atau Mobile Banking. Nominal otomatis terisi persis.
          </p>
          <button
            type="button"
            onclick={copyQris}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11px]"
          >
            <Copy class="w-3.5 h-3.5" />
            <span>Salin Payload QRIS</span>
          </button>
        {:else}
          <div class="rounded-xl bg-amber-50 border border-amber-200 p-4 text-amber-800 text-xs">
            QRIS Statis Apoteku belum dikonfigurasi oleh Superadmin di tab <strong>Pengaturan QRIS Dinamis</strong>.
          </div>
        {/if}
      </div>

      <div class="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2">
        <button type="button" onclick={onClose} class="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs">
          Tutup
        </button>
        {#if canConfirmPayment}
          <button
            type="button"
            disabled={isConfirming}
            onclick={onConfirmPayment}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold text-xs disabled:opacity-60"
          >
            <CheckCircle2 class="w-3.5 h-3.5" />
            <span>{isConfirming ? "Mengirim..." : "Saya Sudah Bayar (Konfirmasi)"}</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
