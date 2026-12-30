<script lang="ts">
  import { Copy, ExternalLink, Loader2, ShieldCheck } from "lucide-svelte";
  import {
    formatRupiah,
    type ManualBankAccount,
    type PaymentChannelCategory,
    type PaymentChannelMeta,
    type PaymentInstructions
  } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  interface Props {
    amount: number;
    paymentChannel: string;
    selectedCategory: PaymentChannelCategory;
    activeChannelMeta: PaymentChannelMeta;
    paymentInstructions: PaymentInstructions | null;
    effectiveManualAccounts: ManualBankAccount[];
    qrisConfigured: boolean;
    isSwitchingChannel: boolean;
    gatewayMode: string;
    displayQrSrc: string;
    effectiveQrUrl: string | null;
    dynamicQris: string | null;
    onQrImageError: () => void;
  }

  let {
    amount,
    paymentChannel,
    selectedCategory,
    activeChannelMeta,
    paymentInstructions,
    effectiveManualAccounts,
    qrisConfigured,
    isSwitchingChannel,
    gatewayMode,
    displayQrSrc,
    effectiveQrUrl,
    dynamicQris,
    onQrImageError
  }: Props = $props();

  function copyText(value: string | null | undefined, title: string, desc: string) {
    if (!value || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(value);
    alertStore.success(title, desc);
  }
</script>

{#if isSwitchingChannel}
  <div class="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
    <Loader2 class="w-6 h-6 animate-spin text-indigo-600" />
    <span>Menyiapkan instruksi {activeChannelMeta.shortLabel}...</span>
  </div>
{:else if selectedCategory === "MANUAL_BANK"}
  <div class="space-y-3 text-xs">
    {#if effectiveManualAccounts.length > 0}
      <div class="space-y-2">
        {#each effectiveManualAccounts as acc}
          <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
            <div>
              <div class="font-bold text-slate-900">{acc.bankName}</div>
              <div class="text-sm font-mono font-black text-indigo-700 mt-0.5">{acc.accountNumber}</div>
              <div class="text-[11px] text-slate-500">a.n. {acc.accountHolder}</div>
            </div>
            <button
              type="button"
              onclick={() => copyText(acc.accountNumber, "Rekening Disalin", `${acc.bankName} ${acc.accountNumber}`)}
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-[11px]"
            >
              <Copy class="w-3.5 h-3.5" />
              <span>Salin</span>
            </button>
          </div>
        {/each}
      </div>
      <p class="text-[11px] text-slate-500">
        Transfer tepat sejumlah <strong>{formatRupiah(amount)}</strong>, lalu klik tombol <strong>Saya Sudah Transfer</strong> di bawah agar tim Apoteku segera memverifikasi.
      </p>
    {:else}
      <div class="rounded-xl bg-amber-50 border border-amber-200 p-4 text-amber-800">
        Rekening transfer manual belum diatur oleh Superadmin. Silakan pilih metode pembayaran otomatis (QRIS, Virtual Account, atau E-Wallet).
      </div>
    {/if}
  </div>
{:else if selectedCategory === "VIRTUAL_ACCOUNT" && qrisConfigured}
  <div class="space-y-3 text-center">
    {#if paymentChannel === "VA_MANDIRI" && paymentInstructions?.billerCode && paymentInstructions?.billKey}
      <div class="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3 text-left">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-slate-700">Mandiri Bill Payment</span>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">Verifikasi Otomatis</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <div class="text-[10px] text-slate-500">Kode Perusahaan (Biller)</div>
              <div class="text-base font-mono font-black text-slate-900">{paymentInstructions.billerCode}</div>
            </div>
            <button
              type="button"
              onclick={() => copyText(paymentInstructions?.billerCode, "Biller Code Disalin", "Tempel pada kolom Biller Code simulator/Livin.")}
              class="p-1.5 rounded bg-slate-100 hover:bg-slate-200"
            >
              <Copy class="w-3.5 h-3.5" />
            </button>
          </div>
          <div class="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <div class="text-[10px] text-slate-500">Kode Bayar (Bill Key)</div>
              <div class="text-base font-mono font-black text-indigo-700">{paymentInstructions.billKey}</div>
            </div>
            <button
              type="button"
              onclick={() => copyText(paymentInstructions?.billKey, "Bill Key Disalin", "Tempel pada kolom Bill Key simulator/Livin.")}
              class="p-1.5 rounded bg-slate-100 hover:bg-slate-200"
            >
              <Copy class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    {:else if paymentInstructions?.vaNumber}
      <div class="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4 space-y-2">
        <div class="text-xs font-semibold text-slate-600">
          Virtual Account <strong class="text-slate-900">{paymentInstructions.bankName || activeChannelMeta.shortLabel}</strong>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <span class="text-lg sm:text-2xl font-mono font-black tracking-wider text-indigo-700 select-all break-all">
            {paymentInstructions.vaNumber}
          </span>
          <button
            type="button"
            onclick={() => copyText(paymentInstructions?.vaNumber, "Nomor VA Disalin", `Salin ke m-Banking atau Simulator ${activeChannelMeta.shortLabel}.`)}
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0"
          >
            <Copy class="w-3.5 h-3.5" />
            <span>Salin</span>
          </button>
        </div>
        <p class="text-[11px] text-slate-500">
          {gatewayMode === "SANDBOX"
            ? "Uji bayar via simulator.sandbox.midtrans.com → menu Virtual Account / Mandiri Bill."
            : "Transfer melalui m-Banking / ATM ke nomor Virtual Account di atas; status lunas otomatis."}
        </p>
      </div>
    {/if}
  </div>
{:else if qrisConfigured && (displayQrSrc || paymentInstructions?.deeplinkUrl)}
  <div class="text-center space-y-3">
    {#if displayQrSrc}
      <div class="inline-flex flex-col items-center p-3 bg-white border border-slate-200 rounded-2xl shadow-xs">
        <img
          src={displayQrSrc}
          alt="QR Code Pembayaran"
          onerror={onQrImageError}
          class="w-44 h-44 sm:w-52 sm:h-52 object-contain"
        />
        <span class="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
          <ShieldCheck class="w-3.5 h-3.5 shrink-0" />
          <span class="sm:hidden">Scan via E-Wallet / m-Banking</span>
          <span class="hidden sm:inline">
            {selectedCategory === "EWALLET"
              ? `Scan dengan aplikasi ${activeChannelMeta.shortLabel}`
              : "Scan dengan GoPay, OVO, DANA, ShopeePay, atau Mobile Banking"}
          </span>
        </span>
      </div>
    {/if}

    <div class="flex flex-wrap justify-center gap-2">
      {#if paymentInstructions?.deeplinkUrl}
        <a
          href={paymentInstructions.deeplinkUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700"
        >
          <ExternalLink class="w-3.5 h-3.5" />
          <span class="sm:hidden">Buka {activeChannelMeta.shortLabel}</span>
          <span class="hidden sm:inline">Buka Aplikasi {activeChannelMeta.shortLabel}</span>
        </a>
      {/if}

      {#if effectiveQrUrl}
        <button
          type="button"
          onclick={() => copyText(effectiveQrUrl, "URL QR Simulator Disalin", "Tempel URL ini ke kotak QR Code Image URL di simulator.sandbox.midtrans.com.")}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200"
        >
          <Copy class="w-3.5 h-3.5" />
          <span class="sm:hidden">Salin URL</span>
          <span class="hidden sm:inline">Salin URL QR (Simulator)</span>
        </button>
      {/if}

      {#if paymentInstructions?.qrString || dynamicQris}
        <button
          type="button"
          onclick={() => copyText(paymentInstructions?.qrString || dynamicQris, "String QRIS Disalin", "String EMVCo berhasil disalin.")}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
        >
          <Copy class="w-3.5 h-3.5" />
          <span class="sm:hidden">Salin QRIS</span>
          <span class="hidden sm:inline">Salin String QRIS</span>
        </button>
      {/if}
    </div>
  </div>
{:else}
  <div class="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-800 space-y-1">
    <div class="font-bold">Channel Pembayaran Belum Dikonfigurasi</div>
    <p>
      Isi <code class="font-mono">MIDTRANS_SERVER_KEY</code> di <code class="font-mono">.env</code> atau atur metode cadangan di <strong>Pengaturan Pembayaran</strong>.
    </p>
  </div>
{/if}
