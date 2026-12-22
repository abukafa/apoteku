<script lang="ts">
  import { onDestroy } from "svelte";
  import QRCode from "qrcode";
  import { CheckCircle2, Copy, Loader2, QrCode, RefreshCw, ShieldCheck, X } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  let {
    open = false,
    invoiceNo = "",
    amount = 0,
    merchantName = "APOTEKU INDONESIA",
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
    onClose = () => {},
    onConfirmPayment = () => {},
    onCheckStatus = () => {}
  }: {
    open?: boolean;
    invoiceNo?: string;
    amount?: number;
    merchantName?: string;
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
    onClose?: () => void;
    onConfirmPayment?: () => void;
    onCheckStatus?: () => void;
  } = $props();

  let qrDataUrl = $state<string>("");
  let qrImgLoadError = $state<boolean>(false);
  let remainingSeconds = $state<number>(0);
  let countdownTimer: ReturnType<typeof setInterval> | null = null;

  function stopTimer() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function formatCountdown(secs: number): string {
    const s = Math.max(0, Math.floor(secs));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  $effect(() => {
    qrImgLoadError = false;
    if (open && dynamicQris) {
      QRCode.toDataURL(dynamicQris, { width: 260, margin: 2 })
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
    if (!open || !qrExpiresAt) {
      remainingSeconds = 0;
      return;
    }
    const updateRemaining = () => {
      const diff = Math.max(0, Math.floor((new Date(qrExpiresAt).getTime() - Date.now()) / 1000));
      remainingSeconds = diff;
      if (diff <= 0) stopTimer();
    };
    updateRemaining();
    countdownTimer = setInterval(updateRemaining, 1000);
    return () => stopTimer();
  });

  onDestroy(() => stopTimer());

  function copyQrImageUrl() {
    if (!qrImageUrl || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(qrImageUrl);
    alertStore.success(
      "URL QR Simulator Disalin",
      "Tempel URL ini ke kotak QR Code Image URL di simulator.sandbox.midtrans.com."
    );
  }

  function copyQrisPayload() {
    if (!dynamicQris || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(dynamicQris);
    alertStore.success(
      "String EMVCo QRIS Disalin",
      "String EMVCo disalin (untuk simulator Midtrans web, gunakan tombol Salin URL QR Simulator)."
    );
  }

  const isMidtrans = $derived(gatewayProvider === "MIDTRANS");
  const displayQrSrc = $derived((!qrImgLoadError && qrImageUrl) ? qrImageUrl : qrDataUrl);
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center">
            <QrCode class="w-4 h-4" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900">Pembayaran QRIS Dinamis</h3>
            <p class="text-[11px] text-slate-500 font-mono">{invoiceNo}</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          {#if isMidtrans}
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {gatewayMode === 'SANDBOX' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}">
              Midtrans {gatewayMode === "SANDBOX" ? "Sandbox" : "Live"}
            </span>
          {:else if gatewayProvider === "EMVCO"}
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
              QRIS EMVCo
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

      <div class="p-5 space-y-4 text-center">
        <div class="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3">
          <div class="text-[11px] text-indigo-600 font-semibold uppercase tracking-wide">{merchantName}</div>
          <div class="text-2xl font-black text-slate-900 mt-0.5">{formatRupiah(amount)}</div>
          <div class="text-[11px] text-slate-500 mt-1 flex items-center justify-center gap-2">
            <span>Nominal terkunci otomatis</span>
            {#if remainingSeconds > 0}
              <span class="px-1.5 py-0.5 rounded bg-white border border-indigo-200 font-mono font-bold text-indigo-700">
                {formatCountdown(remainingSeconds)}
              </span>
            {/if}
          </div>
        </div>

        {#if gatewayWarning}
          <div class="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 text-left">
            {gatewayWarning}
          </div>
        {/if}

        {#if qrisConfigured && displayQrSrc}
          <div class="inline-flex flex-col items-center p-3 bg-white border border-slate-200 rounded-2xl shadow-xs">
            <img
              src={displayQrSrc}
              alt="QR Code Pembayaran QRIS"
              onerror={() => {
                qrImgLoadError = true;
              }}
              class="w-56 h-56 object-contain"
            />
            <span class="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
              <ShieldCheck class="w-3.5 h-3.5" />
              Scan dengan GoPay, OVO, DANA, ShopeePay, atau Mobile Banking
            </span>
          </div>

          {#if isMidtrans}
            <div class="rounded-lg bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800 flex items-center justify-center gap-2">
              {#if isCheckingStatus}
                <Loader2 class="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
              {:else}
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              {/if}
              <span>Mengecek status pembayaran otomatis setiap 4 detik...</span>
            </div>
          {/if}

          <div class="flex flex-wrap justify-center gap-2">
            {#if qrImageUrl}
              <button
                type="button"
                onclick={copyQrImageUrl}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200"
              >
                <Copy class="w-3.5 h-3.5" />
                <span>Salin URL QR (Simulator)</span>
              </button>
            {/if}

            {#if dynamicQris}
              <button
                type="button"
                onclick={copyQrisPayload}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
              >
                <Copy class="w-3.5 h-3.5" />
                <span>Salin String QRIS</span>
              </button>
            {/if}

            {#if isMidtrans}
              <button
                type="button"
                disabled={isCheckingStatus}
                onclick={onCheckStatus}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50"
              >
                <RefreshCw class="w-3.5 h-3.5 {isCheckingStatus ? 'animate-spin' : ''}" />
                <span>{isCheckingStatus ? "Mengecek..." : "Cek Status Pembayaran"}</span>
              </button>
            {/if}
          </div>
        {:else}
          <div class="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-800 text-left space-y-1">
            <div class="font-bold">QRIS Belum Dikonfigurasi</div>
            <p>
              Isi <code class="font-mono">MIDTRANS_SERVER_KEY</code> di <code class="font-mono">.env</code> atau atur string QRIS Statis di menu <strong>Pengaturan QRIS Dinamis &amp; Auto-Billing</strong>.
            </p>
          </div>
        {/if}
      </div>

      <div class="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onclick={onClose}
          class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
        >
          Tutup (Lanjut Nanti)
        </button>

        {#if canConfirmPayment && !isMidtrans}
          <button
            type="button"
            disabled={isConfirming}
            onclick={onConfirmPayment}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 class="w-4 h-4" />
            <span>{isConfirming ? "Mengirim..." : "Saya Sudah Bayar (Konfirmasi)"}</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
