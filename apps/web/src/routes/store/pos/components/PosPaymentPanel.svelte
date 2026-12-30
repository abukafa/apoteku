<script lang="ts">
  import QRCode from "qrcode";
  import NumberInput from "$lib/components/ui/NumberInput.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { PaymentMethod, Customer, CartItem, PriceTier } from "../types";
  import { formatTime } from "../utils";

  let {
    isPaymentPanelVisible = true,
    isFullscreen = false,
    showPaymentPanelInWindowed = $bindable(false),
    paymentMethodSelectEl = $bindable(null),
    cashPaidInputEl = $bindable(null),
    selectedPaymentMethod = $bindable("CASH"),
    cashPaid = $bindable(0),
    changeAmount = 0,
    qrisRef = "",
    qrisChannel = "QRIS",
    qrisCountdown = 0,
    qrisStatus = "WAITING",
    qrisQrString = "",
    qrisQrImageUrl = "",
    qrisDeeplinkUrl = "",
    qrisBankName = "",
    qrisVaNumber = "",
    qrisBillerCode = "",
    qrisBillKey = "",
    qrisProvider = "SIMULATION",
    qrisMode = "UNCONFIGURED",
    qrisLoading = false,
    qrisChecking = false,
    tempoDueDate = $bindable(""),
    tempoDownPayment = $bindable(0),
    selectedCustomer = null,
    patientName = "",
    cart = [],
    totalTuslah = 0,
    totalEmbalase = 0,
    totals = {
      subtotal: 0,
      totalDiscount: 0,
      taxAmount: 0,
      roundingDifference: 0,
      grandTotal: 0
    },
    serviceFee = 0,
    serviceFeeNote = "",
    customerTypeDropdown = "general",
    shippingCost = 0,
    courierName = "",
    isTaxApplied = $bindable(false),
    onCheckoutSubmit,
    onInitQris,
    onSimulateQrisSuccess,
    onCheckQrisStatus = () => {},
    onSwitchDigitalChannel = (_ch: string) => {},
    onFocusSearchInput
  }: {
    isPaymentPanelVisible?: boolean;
    isFullscreen?: boolean;
    showPaymentPanelInWindowed?: boolean;
    paymentMethodSelectEl?: HTMLSelectElement | null;
    cashPaidInputEl?: HTMLInputElement | null;
    selectedPaymentMethod?: PaymentMethod;
    cashPaid?: number;
    changeAmount?: number;
    qrisRef?: string;
    qrisChannel?: string;
    qrisCountdown?: number;
    qrisStatus?: string;
    qrisQrString?: string;
    qrisQrImageUrl?: string;
    qrisDeeplinkUrl?: string;
    qrisBankName?: string;
    qrisVaNumber?: string;
    qrisBillerCode?: string;
    qrisBillKey?: string;
    qrisProvider?: string;
    qrisMode?: string;
    qrisLoading?: boolean;
    qrisChecking?: boolean;
    tempoDueDate?: string;
    tempoDownPayment?: number;
    selectedCustomer?: Customer | null;
    patientName?: string;
    cart?: CartItem[];
    totalTuslah?: number;
    totalEmbalase?: number;
    totals?: {
      subtotal: number;
      totalDiscount: number;
      taxAmount: number;
      roundingDifference: number;
      grandTotal: number;
    };
    serviceFee?: number;
    serviceFeeNote?: string;
    customerTypeDropdown?: PriceTier;
    shippingCost?: number;
    courierName?: string;
    isTaxApplied?: boolean;
    onCheckoutSubmit: () => void;
    onInitQris: (force?: boolean) => void;
    onSimulateQrisSuccess: () => void;
    onCheckQrisStatus?: () => void;
    onSwitchDigitalChannel?: (channel: string) => void;
    onFocusSearchInput: () => void;
  } = $props();

  let qrisQrDataUrl = $state("");
  let qrisImgLoadError = $state(false);

  $effect(() => {
    qrisImgLoadError = false;
    if (selectedPaymentMethod === "QRIS" && qrisQrString) {
      QRCode.toDataURL(qrisQrString, { width: 192, margin: 1 })
        .then((url) => {
          qrisQrDataUrl = url;
        })
        .catch(() => {
          qrisQrDataUrl = "";
        });
    } else {
      qrisQrDataUrl = "";
    }
  });

  const displayPosQrSrc = $derived((!qrisImgLoadError && qrisQrImageUrl) ? qrisQrImageUrl : qrisQrDataUrl);

  function copyPosQrUrl() {
    if (!qrisQrImageUrl || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(qrisQrImageUrl);
    alertStore.toast(
      "Tempel URL ini ke kotak QR Code Image URL di simulator.sandbox.midtrans.com.",
      "success",
      "URL QR Simulator Disalin"
    );
  }

  function copyPosQrisString() {
    if (!qrisQrString || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(qrisQrString);
    alertStore.toast("String EMVCo QRIS POS disalin.", "success", "QRIS Disalin");
  }
</script>

<!-- BOTTOM SUMMARIES & IN-PLACE PAYMENT PANEL (ZERO MODAL) -->
<div
  tabindex="-1"
  onfocusin={() => {
    if (!isFullscreen) showPaymentPanelInWindowed = true;
  }}
  class="{isPaymentPanelVisible ? 'grid' : 'hidden'} bg-white rounded-xl p-3 border border-slate-200/90 shadow-2xs flex-shrink-0 grid-cols-12 gap-3 text-[11px] animate-fadeIn"
>
  <!-- Col 1: In-Place Payment Controls -->
  <div class="col-span-12 md:col-span-6 space-y-2 border-r pr-5">
    <div class="grid grid-cols-12 gap-2 items-center">
      <label for="pos-payment-method-select" class="col-span-3 text-xs font-bold text-slate-700">Pembayaran:</label>
      <div class="col-span-9 flex items-center gap-1.5">
        <select
          id="pos-payment-method-select"
          bind:this={paymentMethodSelectEl}
          bind:value={selectedPaymentMethod}
          onkeydown={(e) => {
            if (e.key === "Tab" && e.shiftKey) {
              e.preventDefault();
              onFocusSearchInput();
            }
          }}
          onchange={() => {
            if (selectedPaymentMethod === "QRIS") onInitQris();
            if (selectedPaymentMethod === "TEMPO" && !tempoDueDate) {
              const d = new Date();
              d.setDate(d.getDate() + 30);
              tempoDueDate = d.toISOString().slice(0, 10);
            }
          }}
          class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-800"
        >
          <option value="CASH">1 - Tunai / Uang</option>
          <option value="QRIS">2 - QRIS / E-Wallet / VA</option>
          <option value="TEMPO">3 - Bon / Kredit Tempo</option>
          <option value="TRANSFER">4 - Transfer Bank</option>
          <option value="DEBIT">5 - Kartu Debit / EDC</option>
        </select>
        {#if !isFullscreen}
          <button
            type="button"
            onclick={() => {
              showPaymentPanelInWindowed = false;
              onFocusSearchInput();
            }}
            class="w-20 px-2 py-1.5 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200 flex-shrink-0 cursor-pointer"
            title="Sembunyikan panel pembayaran di mode layar biasa (Esc)"
            tabindex="-1"
          >
            Esc ✕
          </button>
        {/if}
      </div>
    </div>

    {#if selectedPaymentMethod === "CASH"}
      <div class="grid grid-cols-12 gap-2 items-center">
        <label for="pos-cash-paid-input" class="col-span-3 text-sm font-bold text-slate-700">Bayar Uang:</label>
        <div class="col-span-9 flex items-center gap-1.5">
          <NumberInput
            id="pos-cash-paid-input"
            thousandSeparator="."
            bind:inputEl={cashPaidInputEl}
            min={0}
            bind:value={cashPaid}
            selectOnFocus
            onkeydown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onCheckoutSubmit();
              }
            }}
            class="flex-1 bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-mono font-bold text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="button"
            onclick={() => (cashPaid = totals.grandTotal)}
            class="w-20 px-2 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 border border-slate-200 focus:border-blue-500 focus:outline-none cursor-pointer"
          >
            Uang Pas
          </button>
        </div>
      </div>

      <div class="flex justify-between items-center text-xs pt-1 border-t border-slate-100">
        <span class="text-slate-600">Kembalian:</span>
        <span class="font-mono font-black text-sm text-amber-600">
          Rp {changeAmount.toLocaleString("id-ID")}
        </span>
      </div>
    {:else if selectedPaymentMethod === "QRIS"}
      <div class="grid grid-cols-12 gap-2 items-start">
        <div class="col-span-3"></div>
        <div class="col-span-9">
          <div class="p-2.5 rounded-lg bg-blue-50/90 border border-blue-200 text-xs space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-blue-900 flex items-center gap-1.5 flex-wrap">
                  <span>QRIS: {qrisRef || "-"}</span>
                  {#if qrisProvider === "MIDTRANS"}
                    <span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800">
                      Midtrans {qrisMode === "SANDBOX" ? "Sandbox" : "Live"}
                    </span>
                  {:else}
                    <span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 text-slate-700">
                      Simulasi
                    </span>
                  {/if}
                </div>
                <div class="text-[10px] text-blue-700">
                  Waktu: {formatTime(qrisCountdown)} &bull; Status: {qrisStatus}
                </div>
              </div>
              {#if qrisStatus === "WAITING"}
                <div class="flex items-center gap-1 shrink-0">
                  {#if qrisProvider === "MIDTRANS"}
                    <button
                      type="button"
                      disabled={qrisChecking}
                      onclick={onCheckQrisStatus}
                      class="px-2 py-1 rounded bg-white border border-blue-300 hover:bg-blue-100 text-blue-800 font-bold text-[10px] cursor-pointer disabled:opacity-50"
                    >
                      {qrisChecking ? "Cek..." : "Cek Status"}
                    </button>
                  {/if}
                  <button
                    type="button"
                    onclick={onSimulateQrisSuccess}
                    class="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    {qrisProvider === "MIDTRANS" ? "Tandai Lunas" : "Simulasi Berhasil"}
                  </button>
                </div>
              {:else if qrisStatus === "PAID"}
                <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] shrink-0">
                  Lunas
                </span>
              {:else}
                <button
                  type="button"
                  onclick={() => onInitQris(true)}
                  class="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] cursor-pointer shrink-0"
                >
                  Buat Ulang QR
                </button>
              {/if}
            </div>

            <!-- Sub-selector Channel Digital POS -->
            <div class="flex flex-wrap items-center gap-1 pb-1 border-b border-blue-200/70">
              {#each [
                { code: "QRIS", label: "QRIS" },
                { code: "GOPAY", label: "GoPay" },
                { code: "SHOPEEPAY", label: "ShopeePay" }
              ] as ch}
                <button
                  type="button"
                  onclick={() => onSwitchDigitalChannel(ch.code)}
                  class="px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer {qrisChannel === ch.code
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-blue-800 border-blue-200 hover:bg-blue-100'}"
                >
                  {ch.label}
                </button>
              {/each}
              <select
                aria-label="Pilih Virtual Account Bank"
                value={qrisChannel.startsWith("VA_") ? qrisChannel : ""}
                onchange={(e) => {
                  const v = (e.currentTarget as HTMLSelectElement).value;
                  if (v) onSwitchDigitalChannel(v);
                }}
                class="px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer {qrisChannel.startsWith('VA_')
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-blue-800 border-blue-200'}"
              >
                <option value="">VA Bank ▾</option>
                <option value="VA_BCA" class="text-slate-900 bg-white">BCA VA</option>
                <option value="VA_BSI" class="text-slate-900 bg-white">BSI VA</option>
                <option value="VA_BNI" class="text-slate-900 bg-white">BNI VA</option>
                <option value="VA_BRI" class="text-slate-900 bg-white">BRI VA</option>
                <option value="VA_MANDIRI" class="text-slate-900 bg-white">Mandiri Bill</option>
                <option value="VA_PERMATA" class="text-slate-900 bg-white">Permata VA</option>
                <option value="VA_CIMB" class="text-slate-900 bg-white">CIMB VA</option>
              </select>
            </div>

            {#if qrisLoading}
              <div class="text-[11px] text-blue-700 py-2 text-center">Membuat instruksi {qrisChannel}...</div>
            {:else if qrisChannel === "VA_MANDIRI" && qrisBillerCode && qrisBillKey}
              <div class="p-2 rounded bg-white border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div>
                  <span class="text-slate-500">Biller:</span>
                  <strong class="font-mono text-slate-900 mr-2">{qrisBillerCode}</strong>
                  <span class="text-slate-500">Bill Key:</span>
                  <strong class="font-mono text-blue-800">{qrisBillKey}</strong>
                </div>
                <button
                  type="button"
                  onclick={() => {
                    if (typeof navigator !== "undefined") {
                      navigator.clipboard.writeText(qrisBillKey);
                      alertStore.toast("Bill Key disalin.", "success", "Disalin");
                    }
                  }}
                  class="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 font-semibold text-[10px] cursor-pointer"
                >
                  Salin Bill Key
                </button>
              </div>
            {:else if qrisVaNumber}
              <div class="p-2 rounded bg-white border border-blue-200 flex items-center justify-between gap-2 text-[11px]">
                <div>
                  <div class="text-[10px] text-slate-500">VA {qrisBankName || qrisChannel.replace("VA_", "")}</div>
                  <div class="font-mono font-black text-sm text-blue-900">{qrisVaNumber}</div>
                </div>
                <button
                  type="button"
                  onclick={() => {
                    if (typeof navigator !== "undefined") {
                      navigator.clipboard.writeText(qrisVaNumber);
                      alertStore.toast("Nomor VA disalin.", "success", "Disalin");
                    }
                  }}
                  class="px-2 py-1 rounded bg-blue-50 border border-blue-200 text-blue-800 font-semibold text-[10px] cursor-pointer"
                >
                  Salin VA
                </button>
              </div>
            {:else if displayPosQrSrc || qrisDeeplinkUrl}
              <div class="flex items-center gap-3 pt-1">
                {#if displayPosQrSrc}
                  <img
                    src={displayPosQrSrc}
                    alt="QR Pembayaran POS"
                    onerror={() => {
                      qrisImgLoadError = true;
                    }}
                    class="w-24 h-24 rounded-md border border-blue-200 bg-white p-1 shrink-0 object-contain"
                  />
                {/if}
                <div class="text-[10px] text-blue-800 space-y-1.5 min-w-0">
                  <p class="leading-snug">
                    {qrisProvider === "MIDTRANS"
                      ? `Scan QR / bayar via ${qrisChannel}; status otomatis dicek tiap 3 detik.`
                      : "Mode fallback/offline. Klik Simulasi Berhasil setelah menerima pembayaran."}
                  </p>
                  <div class="flex flex-wrap gap-1.5">
                    {#if qrisDeeplinkUrl}
                      <a
                        href={qrisDeeplinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold text-[10px]"
                      >
                        Buka App {qrisChannel}
                      </a>
                    {/if}
                    {#if qrisQrImageUrl}
                      <button
                        type="button"
                        onclick={copyPosQrUrl}
                        class="px-2 py-0.5 rounded bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 font-semibold text-[10px] cursor-pointer"
                      >
                        Salin URL QR (Simulator)
                      </button>
                    {/if}
                    {#if qrisQrString}
                      <button
                        type="button"
                        onclick={copyPosQrisString}
                        class="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 text-blue-800 font-semibold text-[10px] cursor-pointer"
                      >
                        Salin String QRIS
                      </button>
                    {/if}
                    {#if qrisStatus === "WAITING"}
                      <button
                        type="button"
                        onclick={() => onInitQris(true)}
                        class="px-2 py-0.5 rounded bg-white border border-blue-200 hover:bg-blue-100 text-blue-700 font-semibold text-[10px] cursor-pointer"
                      >
                        Muat Ulang
                      </button>
                    {/if}
                  </div>
                </div>
              </div>
            {/if}
          </div>
        </div>
      </div>
    {:else if selectedPaymentMethod === "TEMPO"}
      <div class="grid grid-cols-12 gap-2 items-center">
        <div class="col-span-3"></div>
        <div class="col-span-9">
          <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs">
            <div class="grid grid-cols-2 gap-3 items-center">
              <div class="space-y-1 pr-2 border-r border-amber-200/80">
                <div class="flex items-center justify-between">
                  <span class="font-bold text-amber-900">Bon / Piutang:</span>
                  <span class="font-medium text-amber-800 truncate max-w-[130px]">{selectedCustomer?.name || patientName}</span>
                </div>
                <div class="flex items-center justify-between text-[11px] font-bold text-amber-950 pt-1 border-t border-amber-200">
                  <span>Sisa Piutang:</span>
                  <span class="font-mono">Rp {Math.max(0, totals.grandTotal - tempoDownPayment).toLocaleString("id-ID")}</span>
                </div>
              </div>
              <div class="space-y-1">
                <div class="flex items-center justify-between text-[11px] text-amber-800">
                  <span>Uang Muka (DP):</span>
                  <div class="flex items-center gap-1">
                    <span class="font-mono text-[10px]">Rp</span>
                    <input
                      type="number"
                      bind:value={tempoDownPayment}
                      class="w-24 bg-white border border-amber-300 rounded px-1.5 py-0.5 text-right font-mono font-bold text-slate-800"
                    />
                  </div>
                </div>
                <div class="flex items-center justify-between text-[11px] text-amber-800">
                  <span>Jatuh Tempo:</span>
                  <input
                    type="date"
                    bind:value={tempoDueDate}
                    class="w-32 bg-white border border-amber-300 rounded px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-800"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    {/if}
  </div>

  <!-- Col 2: Physical Quantities Stats -->
  <div class="col-span-12 md:col-span-3 space-y-1.5 border-b md:border-b-0 md:border-r border-slate-200/80 pl-2 pr-5">
    <div class="flex justify-between text-slate-600">
      <span>Jumlah Item:</span>
      <span class="font-mono font-bold text-slate-800">{cart.length} Jenis</span>
    </div>
    <div class="flex justify-between text-slate-600">
      <span>Total Qty Obat:</span>
      <span class="font-mono font-bold text-slate-800">{cart.reduce((s, i) => s + i.quantity, 0)} Pcs/Satuan</span>
    </div>
    <div class="flex justify-between text-slate-600">
      <span>Item Resep (R/):</span>
      <span class="font-mono font-bold text-blue-700">{cart.filter((i) => i.isPrescription).length} R/</span>
    </div>
    <div class="flex justify-between text-slate-600">
      <span>Total Tuslah:</span>
      <span class="font-mono font-bold text-slate-800">Rp {totalTuslah.toLocaleString("id-ID")}</span>
    </div>
    <div class="flex justify-between text-slate-600">
      <span>Total Embalase:</span>
      <span class="font-mono font-bold text-slate-800">Rp {totalEmbalase.toLocaleString("id-ID")}</span>
    </div>
  </div>

  <!-- Col 3: Financial Breakdown -->
  <div class="col-span-12 md:col-span-3 space-y-1.5 px-2">
    <div class="flex justify-between text-slate-600">
      <span>Subtotal Obat:</span>
      <span class="font-mono font-semibold text-slate-800">Rp {totals.subtotal.toLocaleString("id-ID")}</span>
    </div>
    <div class="flex justify-between text-slate-600 items-center">
      <span>Total Diskon:</span>
      <span class="font-mono font-semibold text-rose-600">- Rp {totals.totalDiscount.toLocaleString("id-ID")}</span>
    </div>
    {#if serviceFee > 0}
      <div class="flex justify-between text-slate-600 items-center">
        <span>Biaya Jasa{serviceFeeNote ? ` (${serviceFeeNote})` : ""}:</span>
        <span class="font-mono font-semibold text-emerald-700">Rp {serviceFee.toLocaleString("id-ID")}</span>
      </div>
    {/if}
    {#if customerTypeDropdown === "delivery" && shippingCost > 0}
      <div class="flex justify-between text-slate-600 items-center">
        <span>Ongkir ({courierName}):</span>
        <span class="font-mono font-semibold text-orange-700">Rp {shippingCost.toLocaleString("id-ID")}</span>
      </div>
    {/if}
    <div class="flex justify-between text-slate-600 items-center">
      <label class="inline-flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" bind:checked={isTaxApplied} class="w-3.5 h-3.5 rounded text-blue-600" />
        <span>PPN 11%:</span>
      </label>
      <span class="font-mono text-slate-700">Rp {totals.taxAmount.toLocaleString("id-ID")}</span>
    </div>
    <div class="flex justify-between text-slate-600">
      <span>Pembulatan Kasir:</span>
      <span class="font-mono text-slate-600">Rp {totals.roundingDifference.toLocaleString("id-ID")}</span>
    </div>
    <div class="flex justify-between text-slate-600 font-black">
      <span>TOTAL TAGIHAN:</span>
      <span class="font-black text-[#10b981]">Rp {totals.grandTotal.toLocaleString("id-ID")}</span>
    </div>
  </div>
</div>
