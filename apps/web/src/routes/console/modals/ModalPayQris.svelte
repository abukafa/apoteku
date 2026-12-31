<script lang="ts">
  import { onDestroy } from "svelte";
  import QRCode from "qrcode";
  import {
    Building2,
    CheckCircle2,
    Landmark,
    Loader2,
    QrCode,
    RefreshCw,
    Smartphone,
    X
  } from "lucide-svelte";
  import {
    DEFAULT_ENABLED_PAYMENT_CHANNELS,
    PAYMENT_CHANNEL_CATALOG,
    formatRupiah,
    resolveInvoiceBreakdown,
    type ManualBankAccount,
    type PaymentChannelCategory,
    type PaymentInstructions
  } from "@apoteku/core";
  import PaymentChannelInstructions from "./PaymentChannelInstructions.svelte";

  let {
    open = false,
    invoiceNo = "",
    baseAmount = 0,
    discountAmount = 0,
    prorationCredit = 0,
    voucherCode = null as string | null,
    amount = 0,
    merchantName = "APOTEKU INDONESIA",
    paymentChannel = "QRIS",
    paymentInstructions = null as PaymentInstructions | null,
    enabledPaymentChannels = [...DEFAULT_ENABLED_PAYMENT_CHANNELS] as string[],
    manualBankAccounts = [] as ManualBankAccount[],
    dynamicQris = null as string | null,
    qrImageUrl = null as string | null,
    qrExpiresAt = null as string | null,
    gatewayProvider = "NONE",
    gatewayMode = "UNCONFIGURED",
    gatewayWarning = null as string | null,
    qrisConfigured = false,
    canConfirmPayment = false,
    isConfirming = false,
    isCheckingStatus = false,
    isSwitchingChannel = false,
    onClose = () => {},
    onConfirmPayment = (_proof?: { payerName: string; paymentRef: string; proofImageUrl?: string }) => {},
    onCheckStatus = () => {},
    onSelectChannel = (_channel: string) => {}
  }: {
    open?: boolean;
    invoiceNo?: string;
    baseAmount?: number;
    discountAmount?: number;
    prorationCredit?: number;
    voucherCode?: string | null;
    amount?: number;
    merchantName?: string;
    paymentChannel?: string;
    paymentInstructions?: PaymentInstructions | null;
    enabledPaymentChannels?: string[];
    manualBankAccounts?: ManualBankAccount[];
    dynamicQris?: string | null;
    qrImageUrl?: string | null;
    qrExpiresAt?: string | null;
    gatewayProvider?: string;
    gatewayMode?: string;
    gatewayWarning?: string | null;
    qrisConfigured?: boolean;
    canConfirmPayment?: boolean;
    isConfirming?: boolean;
    isCheckingStatus?: boolean;
    isSwitchingChannel?: boolean;
    onClose?: () => void;
    onConfirmPayment?: (proof?: { payerName: string; paymentRef: string; proofImageUrl?: string }) => void;
    onCheckStatus?: () => void;
    onSelectChannel?: (channel: string) => void;
  } = $props();

  let payerName = $state("");
  let paymentRef = $state("");
  let proofImageUrl = $state("");
  let isUploadingProof = $state(false);
  let proofError = $state("");

  async function handleUploadProof(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    isUploadingProof = true;
    proofError = "";
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", "billing");
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json();
      if (data?.success && data?.url) {
        proofImageUrl = data.url;
      } else {
        proofError = data?.error || "Gagal mengunggah bukti";
      }
    } catch (err: any) {
      proofError = err?.message || "Gagal mengunggah bukti";
    } finally {
      isUploadingProof = false;
    }
  }

  let qrDataUrl = $state<string>("");
  let qrImgLoadError = $state<boolean>(false);
  let remainingSeconds = $state<number>(0);
  let countdownTimer: ReturnType<typeof setInterval> | null = null;

  const availableChannels = $derived.by(() => {
    const enabled = new Set(
      enabledPaymentChannels?.length ? enabledPaymentChannels : DEFAULT_ENABLED_PAYMENT_CHANNELS
    );
    return PAYMENT_CHANNEL_CATALOG.filter((c) => c.supportsBilling && enabled.has(c.code));
  });

  const activeChannelMeta = $derived(
    PAYMENT_CHANNEL_CATALOG.find((c) => c.code === paymentChannel) || PAYMENT_CHANNEL_CATALOG[0]
  );

  const selectedCategory = $derived<PaymentChannelCategory>(activeChannelMeta.category);

  const vaChannels = $derived(availableChannels.filter((c) => c.category === "VIRTUAL_ACCOUNT"));
  const ewalletChannels = $derived(availableChannels.filter((c) => c.category === "EWALLET"));
  const hasQris = $derived(availableChannels.some((c) => c.code === "QRIS"));
  const hasManual = $derived(availableChannels.some((c) => c.code === "MANUAL_TRANSFER"));

  function stopTimer() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function formatCountdown(secs: number): string {
    const s = Math.max(0, Math.floor(secs));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  $effect(() => {
    qrImgLoadError = false;
    const rawQr = paymentInstructions?.qrString || dynamicQris;
    if (open && rawQr) {
      QRCode.toDataURL(rawQr, { width: 240, margin: 2 })
        .then((url) => {
          qrDataUrl = url;
        })
        .catch(() => {
          qrDataUrl = "";
        });
    } else {
      qrDataUrl = "";
    }
  });

  $effect(() => {
    stopTimer();
    const exp = paymentInstructions?.expiresAt || qrExpiresAt;
    if (!open || !exp) {
      remainingSeconds = 0;
      return;
    }
    const updateRemaining = () => {
      const diff = Math.max(0, Math.floor((new Date(exp).getTime() - Date.now()) / 1000));
      remainingSeconds = diff;
      if (diff <= 0) stopTimer();
    };
    updateRemaining();
    countdownTimer = setInterval(updateRemaining, 1000);
    return () => stopTimer();
  });

  onDestroy(() => stopTimer());

  function selectCategory(category: PaymentChannelCategory) {
    if (isSwitchingChannel) return;
    if (category === "QRIS") onSelectChannel("QRIS");
    else if (category === "VIRTUAL_ACCOUNT" && vaChannels[0]) onSelectChannel(vaChannels[0].code);
    else if (category === "EWALLET" && ewalletChannels[0]) onSelectChannel(ewalletChannels[0].code);
    else if (category === "MANUAL_BANK") onSelectChannel("MANUAL_TRANSFER");
  }

  const invoiceBreakdown = $derived(
    resolveInvoiceBreakdown({
      amount,
      baseAmount,
      discountAmount,
      prorationCredit,
      voucherCode
    })
  );

  const isMidtrans = $derived(gatewayProvider === "MIDTRANS");
  const effectiveQrUrl = $derived(paymentInstructions?.qrImageUrl || qrImageUrl);
  const displayQrSrc = $derived((!qrImgLoadError && effectiveQrUrl) ? effectiveQrUrl : qrDataUrl);
  const effectiveManualAccounts = $derived(
    (paymentInstructions?.manualAccounts && paymentInstructions.manualAccounts.length > 0
      ? paymentInstructions.manualAccounts
      : manualBankAccounts
    ).filter((a) => a.isActive !== false)
  );
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-2.5 sm:p-4 overflow-y-auto">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden my-auto">
      <!-- Header -->
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <div class="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            {#if selectedCategory === "VIRTUAL_ACCOUNT"}
              <Landmark class="w-4 h-4" />
            {:else if selectedCategory === "EWALLET"}
              <Smartphone class="w-4 h-4" />
            {:else if selectedCategory === "MANUAL_BANK"}
              <Building2 class="w-4 h-4" />
            {:else}
              <QrCode class="w-4 h-4" />
            {/if}
          </div>
          <div class="min-w-0">
            <h3 class="text-sm font-bold text-slate-900 truncate">
              <span class="sm:hidden">Pembayaran</span>
              <span class="hidden sm:inline">Checkout Pembayaran Langganan</span>
            </h3>
            <p class="text-[10px] sm:text-[11px] text-slate-500 font-mono truncate">{invoiceNo}</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {#if isMidtrans}
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {gatewayMode === 'SANDBOX' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}">
              <span class="sm:hidden">{gatewayMode === "SANDBOX" ? "Sandbox" : "Live"}</span>
              <span class="hidden sm:inline">Midtrans {gatewayMode === "SANDBOX" ? "Sandbox" : "Live"}</span>
            </span>
          {:else if gatewayProvider === "EMVCO"}
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
              QRIS
            </span>
          {:else if gatewayProvider === "MANUAL"}
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
              Manual
            </span>
          {/if}
          <button
            type="button"
            onclick={onClose}
            class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
            aria-label="Tutup"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div class="p-4 sm:p-5 space-y-3.5 sm:space-y-4">
        <!-- Nominal Banner + Rincian Harga Normal, Diskon & Total Ditagihkan -->
        <div class="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3 space-y-2">
          <div class="flex items-center justify-between gap-2.5">
            <div class="min-w-0">
              <div class="text-[10px] sm:text-[11px] text-indigo-600 font-semibold uppercase tracking-wide truncate">{merchantName}</div>
              <div class="text-[10px] text-slate-500 mt-0.5">Total Ditagihkan</div>
              <div class="text-xl sm:text-2xl font-black text-slate-900 truncate">{formatRupiah(invoiceBreakdown.totalBilled)}</div>
            </div>
            {#if remainingSeconds > 0}
              <div class="text-right shrink-0">
                <div class="text-[10px] text-slate-500">Batas Waktu</div>
                <div class="px-2 py-0.5 rounded bg-white border border-indigo-200 font-mono font-bold text-xs text-indigo-700 mt-0.5">
                  {formatCountdown(remainingSeconds)}
                </div>
              </div>
            {/if}
          </div>

          <div class="pt-2 border-t border-indigo-200/60 space-y-1 text-[11px]">
            <div class="flex items-center justify-between text-slate-600">
              <span>Harga Normal</span>
              <span class="font-semibold text-slate-800">{formatRupiah(invoiceBreakdown.normalAmount)}</span>
            </div>
            <div class="flex items-center justify-between {invoiceBreakdown.hasDiscount ? 'text-emerald-700 font-semibold' : 'text-slate-500'}">
              <span>
                Diskon{invoiceBreakdown.voucherCode ? ` [${invoiceBreakdown.voucherCode}]` : ""}{invoiceBreakdown.discountPercent !== null ? ` (${invoiceBreakdown.discountPercent}%)` : ""}
              </span>
              <span>{invoiceBreakdown.hasDiscount ? `- ${formatRupiah(invoiceBreakdown.discountAmount)}` : formatRupiah(0)}</span>
            </div>
            {#if invoiceBreakdown.hasProration}
              <div class="flex items-center justify-between text-indigo-700 font-semibold">
                <span>Kredit Sisa Masa</span>
                <span>- {formatRupiah(invoiceBreakdown.prorationCredit)}</span>
              </div>
            {/if}
            <div class="flex items-center justify-between font-bold text-slate-900 pt-1 border-t border-indigo-200/50">
              <span>Total Ditagihkan</span>
              <span class="text-indigo-700">{formatRupiah(invoiceBreakdown.totalBilled)}</span>
            </div>
          </div>
        </div>

        <!-- Selector Kategori Pembayaran -->
        {#if canConfirmPayment && availableChannels.length > 1}
          <div class="space-y-2">
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {#if hasQris}
                <button
                  type="button"
                  disabled={isSwitchingChannel}
                  onclick={() => selectCategory("QRIS")}
                  class="px-2 sm:px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors {selectedCategory === 'QRIS'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}"
                >
                  <span class="sm:hidden">QRIS</span>
                  <span class="hidden sm:inline">QRIS Instan</span>
                </button>
              {/if}
              {#if vaChannels.length > 0}
                <button
                  type="button"
                  disabled={isSwitchingChannel}
                  onclick={() => selectCategory("VIRTUAL_ACCOUNT")}
                  class="px-2 sm:px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors {selectedCategory === 'VIRTUAL_ACCOUNT'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}"
                >
                  <span class="sm:hidden">VA Bank</span>
                  <span class="hidden sm:inline">Virtual Account</span>
                </button>
              {/if}
              {#if ewalletChannels.length > 0}
                <button
                  type="button"
                  disabled={isSwitchingChannel}
                  onclick={() => selectCategory("EWALLET")}
                  class="px-2 sm:px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors {selectedCategory === 'EWALLET'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}"
                >
                  E-Wallet
                </button>
              {/if}
              {#if hasManual}
                <button
                  type="button"
                  disabled={isSwitchingChannel}
                  onclick={() => selectCategory("MANUAL_BANK")}
                  class="px-2 sm:px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors {selectedCategory === 'MANUAL_BANK'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}"
                >
                  <span class="sm:hidden">Manual</span>
                  <span class="hidden sm:inline">Transfer Manual</span>
                </button>
              {/if}
            </div>

            {#if selectedCategory === "VIRTUAL_ACCOUNT" && vaChannels.length > 0}
              <div class="flex flex-wrap gap-1.5 pt-1">
                {#each vaChannels as va (va.code)}
                  <button
                    type="button"
                    disabled={isSwitchingChannel}
                    onclick={() => onSelectChannel(va.code)}
                    class="px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors {paymentChannel === va.code
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-400'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}"
                  >
                    {va.shortLabel}
                  </button>
                {/each}
              </div>
            {/if}

            {#if selectedCategory === "EWALLET" && ewalletChannels.length > 0}
              <div class="flex flex-wrap gap-1.5 pt-1">
                {#each ewalletChannels as ew (ew.code)}
                  <button
                    type="button"
                    disabled={isSwitchingChannel}
                    onclick={() => onSelectChannel(ew.code)}
                    class="px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors {paymentChannel === ew.code
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-400'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}"
                  >
                    {ew.shortLabel}
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/if}

        {#if gatewayWarning}
          <div class="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800">
            {gatewayWarning}
          </div>
        {/if}

        <PaymentChannelInstructions
          {amount}
          {paymentChannel}
          {selectedCategory}
          {activeChannelMeta}
          {paymentInstructions}
          {effectiveManualAccounts}
          {qrisConfigured}
          {isSwitchingChannel}
          {gatewayMode}
          {displayQrSrc}
          {effectiveQrUrl}
          {dynamicQris}
          onQrImageError={() => {
            qrImgLoadError = true;
          }}
        />

        {#if isMidtrans && !isSwitchingChannel}
          <div class="rounded-lg bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              {#if isCheckingStatus}
                <Loader2 class="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
              {:else}
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              {/if}
              <span class="sm:hidden truncate">Cek otomatis tiap 4 dtk...</span>
              <span class="hidden sm:inline">Mengecek status pembayaran otomatis tiap 4 detik...</span>
            </div>
            <button
              type="button"
              disabled={isCheckingStatus}
              onclick={onCheckStatus}
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 font-semibold text-[11px] shrink-0 disabled:opacity-50"
            >
              <RefreshCw class="w-3 h-3 {isCheckingStatus ? 'animate-spin' : ''}" />
              <span class="sm:hidden">Cek</span>
              <span class="hidden sm:inline">Cek Status</span>
            </button>
          </div>
        {/if}
      </div>

      <!-- Footer -->
      <div class="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onclick={onClose}
          class="px-3.5 sm:px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
        >
          <span class="sm:hidden">Tutup</span>
          <span class="hidden sm:inline">Tutup (Lanjut Nanti)</span>
        </button>

        {#if canConfirmPayment && !isMidtrans}
          <div class="w-full rounded-xl bg-slate-50 border border-slate-200 p-3 text-left space-y-2 mb-2 text-xs">
            <div class="font-bold text-slate-800">Detail Konfirmasi Pembayaran</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                bind:value={payerName}
                placeholder="Nama Pengirim / Rekening *"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
              <input
                bind:value={paymentRef}
                placeholder="No. Referensi / Catatan *"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
              />
            </div>
            <div class="flex items-center justify-between gap-2">
              <label class="text-[11px] text-slate-600 cursor-pointer underline hover:text-indigo-600">
                <input type="file" accept="image/*" class="hidden" onchange={handleUploadProof} />
                {isUploadingProof
                  ? "Mengunggah bukti..."
                  : proofImageUrl
                    ? "✓ Bukti transfer terunggah (klik untuk ganti)"
                    : "Upload foto bukti transfer"}
              </label>
              {#if proofError}
                <span class="text-[11px] text-rose-600">{proofError}</span>
              {/if}
            </div>
          </div>
          <button
            type="button"
            disabled={isConfirming || !payerName.trim() || !paymentRef.trim()}
            onclick={() => onConfirmPayment({ payerName: payerName.trim(), paymentRef: paymentRef.trim(), proofImageUrl: proofImageUrl || undefined })}
            class="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 class="w-4 h-4" />
            {#if isConfirming}
              <span>Mengirim...</span>
            {:else}
              <span class="sm:hidden">Konfirmasi</span>
              <span class="hidden sm:inline">Saya Sudah Transfer (Konfirmasi)</span>
            {/if}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
