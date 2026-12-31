<script lang="ts">
  import { CreditCard, Landmark, QrCode, Tag, CheckCircle2, AlertCircle } from "lucide-svelte";
  import {
    formatRupiah,
    PAYMENT_CHANNEL_CATALOG,
    resolveInvoiceBreakdown,
    type ManualBankAccount
  } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import type { ConsolePlan } from "../types";

  interface Props {
    open: boolean;
    plan?: ConsolePlan | null;
    invoice?: any | null;
    branchCount?: number;
    enabledPaymentChannels: string[];
    manualBankAccounts: ManualBankAccount[];
    isSubmitting: boolean;
    onClose: () => void;
    onProceed: (payload: { paymentChannel: string; voucherCode?: string }) => void;
  }

  let {
    open,
    plan = null,
    invoice = null,
    branchCount = 1,
    enabledPaymentChannels,
    manualBankAccounts,
    isSubmitting,
    onClose,
    onProceed
  }: Props = $props();

  let selectedChannel = $state("QRIS");
  let voucherInput = $state("");
  let appliedVoucher = $state<{ code: string; discountAmount: number; finalAmount: number } | null>(null);
  let voucherError = $state("");
  let isCheckingVoucher = $state(false);

  const isInvoiceMode = $derived(Boolean(invoice) && !plan);

  const invoiceBreakdown = $derived(
    invoice ? resolveInvoiceBreakdown(invoice) : null
  );

  const basePrice = $derived.by(() => {
    if (invoiceBreakdown) return invoiceBreakdown.normalAmount;
    if (!plan) return 0;
    const unit = Number(plan.price || 0);
    return plan.pricingModel === "PER_BRANCH" ? unit * Math.max(1, branchCount) : unit;
  });

  const discountAmount = $derived(
    invoiceBreakdown ? invoiceBreakdown.discountAmount : appliedVoucher?.discountAmount || 0
  );
  const prorationCredit = $derived(invoiceBreakdown ? invoiceBreakdown.prorationCredit : 0);
  const activeVoucherCode = $derived(
    invoiceBreakdown ? invoiceBreakdown.voucherCode : appliedVoucher?.code || null
  );
  const discountPercent = $derived(
    invoiceBreakdown
      ? invoiceBreakdown.discountPercent
      : basePrice > 0 && discountAmount > 0
        ? Math.round((discountAmount / basePrice) * 10000) / 100
        : null
  );

  const finalAmount = $derived(
    invoiceBreakdown
      ? invoiceBreakdown.totalBilled
      : appliedVoucher
        ? appliedVoucher.finalAmount
        : basePrice
  );

  const extraGatewayChannels = $derived(
    PAYMENT_CHANNEL_CATALOG.filter(
      (c) =>
        c.supportsBilling &&
        c.code !== "QRIS" &&
        c.code !== "MANUAL_TRANSFER" &&
        enabledPaymentChannels.includes(c.code)
    )
  );

  $effect(() => {
    if (open) {
      if (invoice?.paymentChannel) {
        selectedChannel = invoice.paymentChannel;
      } else {
        selectedChannel = enabledPaymentChannels.includes("QRIS")
          ? "QRIS"
          : enabledPaymentChannels[0] || "MANUAL_TRANSFER";
      }
      voucherInput = "";
      appliedVoucher = null;
      voucherError = "";
    }
  });

  async function handleApplyVoucher() {
    if (!voucherInput.trim()) return;
    isCheckingVoucher = true;
    voucherError = "";
    try {
      const res = await api.console.validateVoucher(voucherInput.trim(), basePrice);
      if (res?.success && res.data) {
        appliedVoucher = {
          code: res.data.voucher.code,
          discountAmount: res.data.discountAmount,
          finalAmount: res.data.finalAmount
        };
      } else {
        appliedVoucher = null;
        voucherError = res?.error || "Voucher tidak valid";
      }
    } catch (err: any) {
      appliedVoucher = null;
      voucherError = err?.message || "Voucher tidak valid";
    } finally {
      isCheckingVoucher = false;
    }
  }
</script>

{#if open && (plan || invoice)}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden max-h-[92vh] overflow-y-auto">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <CreditCard class="w-4 h-4 text-indigo-600" />
          <h3 class="text-sm font-bold text-slate-900">
            {isInvoiceMode ? "Pilih Metode Pembayaran" : "Checkout Pembayaran Paket"}
          </h3>
        </div>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm">✕</button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        <!-- Ringkasan Paket / Invoice -->
        <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
          {#if isInvoiceMode && invoice}
            <div class="flex items-center justify-between">
              <span class="font-mono font-bold text-slate-900">{invoice.invoiceNo}</span>
              <span class="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold text-[10px]">
                {invoice.status}
              </span>
            </div>
            {#if invoice.notes}
              <div class="text-[11px] text-slate-500">{invoice.notes}</div>
            {/if}
          {:else if plan}
            <div class="flex items-center justify-between">
              <span class="font-bold text-slate-900">{plan.name}</span>
              <span class="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                {plan.billingCycle}
              </span>
            </div>
            <div class="text-[11px] text-slate-500">
              Kuota: {plan.maxBranches <= 0 ? "Unlimited" : `${plan.minBranches ?? 1}–${plan.maxBranches}`} Cabang •
              {Number(plan.maxUsers || 0) <= 0 ? "Unlimited User" : `Maks. ${plan.maxUsers} User`}
            </div>
          {/if}

          <div class="pt-1.5 border-t border-slate-200 flex items-center justify-between">
            <span class="text-slate-600">Harga Normal</span>
            <span class="font-semibold text-slate-900">{formatRupiah(basePrice)}</span>
          </div>
          <div class="flex items-center justify-between {discountAmount > 0 ? 'text-emerald-600 font-medium' : 'text-slate-500'}">
            <span>
              Diskon{activeVoucherCode ? ` [${activeVoucherCode}]` : ""}{discountPercent !== null ? ` (${discountPercent}%)` : ""}
            </span>
            <span>{discountAmount > 0 ? `- ${formatRupiah(discountAmount)}` : formatRupiah(0)}</span>
          </div>
          {#if prorationCredit > 0}
            <div class="flex items-center justify-between text-indigo-600 font-medium">
              <span>Kredit Sisa Masa</span>
              <span>- {formatRupiah(prorationCredit)}</span>
            </div>
          {/if}
          <div class="flex items-center justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200/80">
            <span>Total Ditagihkan</span>
            <span class="text-indigo-600">{formatRupiah(finalAmount)}</span>
          </div>
        </div>

        <!-- Input Kode Voucher (saat pilih/upgrade paket) -->
        {#if !isInvoiceMode}
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="chk-voucher">Kode Voucher / Promo (Opsional)</label>
            <div class="flex gap-2">
              <div class="relative flex-1">
                <Tag class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="chk-voucher"
                  bind:value={voucherInput}
                  placeholder="Masukkan kode promo..."
                  class="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 uppercase font-mono"
                />
              </div>
              <button
                type="button"
                disabled={isCheckingVoucher || !voucherInput.trim()}
                onclick={handleApplyVoucher}
                class="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold disabled:opacity-50"
              >
                {isCheckingVoucher ? "Cek..." : "Terapkan"}
              </button>
            </div>
            {#if voucherError}
              <p class="text-[11px] text-rose-600 mt-1 flex items-center gap-1">
                <AlertCircle class="w-3 h-3" /> {voucherError}
              </p>
            {:else if appliedVoucher}
              <p class="text-[11px] text-emerald-600 mt-1 flex items-center gap-1">
                <CheckCircle2 class="w-3 h-3" /> Voucher {appliedVoucher.code} berhasil diterapkan!
              </p>
            {/if}
          </div>
        {/if}

        <!-- Pilih Metode Pembayaran -->
        <div class="space-y-2">
          <div class="font-semibold text-slate-700">Pilih Metode Pembayaran</div>

          <label class="flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors {selectedChannel === 'QRIS' ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200 hover:bg-slate-50'}">
            <input type="radio" name="pay_channel" value="QRIS" bind:group={selectedChannel} class="text-indigo-600" />
            <QrCode class="w-4 h-4 text-indigo-600 shrink-0" />
            <div class="flex-1">
              <div class="font-bold text-slate-900">QRIS Dinamis</div>
              <div class="text-[11px] text-slate-500">Scan instan dari GoPay, OVO, DANA, ShopeePay, Mobile Banking</div>
            </div>
          </label>

          <label class="flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors {selectedChannel === 'MANUAL_TRANSFER' ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200 hover:bg-slate-50'}">
            <input type="radio" name="pay_channel" value="MANUAL_TRANSFER" bind:group={selectedChannel} class="text-indigo-600" />
            <Landmark class="w-4 h-4 text-emerald-600 shrink-0" />
            <div class="flex-1">
              <div class="font-bold text-slate-900">Transfer Bank Manual</div>
              <div class="text-[11px] text-slate-500">
                {manualBankAccounts.length > 0
                  ? `${manualBankAccounts.length} rekening tujuan tersedia`
                  : "Transfer ke rekening resmi Apoteku & upload bukti"}
              </div>
            </div>
          </label>

          {#each extraGatewayChannels as ch (ch.code)}
            <label class="flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors {selectedChannel === ch.code ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200 hover:bg-slate-50'}">
              <input type="radio" name="pay_channel" value={ch.code} bind:group={selectedChannel} class="text-indigo-600" />
              <CreditCard class="w-4 h-4 text-slate-600 shrink-0" />
              <div class="flex-1">
                <div class="font-bold text-slate-900">{ch.label}</div>
                <div class="text-[11px] text-slate-500">{ch.category === "VIRTUAL_ACCOUNT" ? "Virtual Account Otomatis" : "Dompet Digital"}</div>
              </div>
            </label>
          {/each}
        </div>
      </div>

      <div class="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex justify-end gap-2">
        <button type="button" onclick={onClose} class="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs">
          Batal
        </button>
        <button
          type="button"
          disabled={isSubmitting}
          onclick={() => onProceed({ paymentChannel: selectedChannel, voucherCode: appliedVoucher?.code })}
          class="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold text-xs disabled:opacity-60"
        >
          {isSubmitting ? "Memproses..." : "Lanjutkan ke Pembayaran"}
        </button>
      </div>
    </div>
  </div>
{/if}
