<script lang="ts">
  import type { Snippet } from "svelte";
  import { AlertCircle, Banknote, CheckCircle2, Landmark, RefreshCw, Wallet } from "lucide-svelte";
  import {
    formatRupiah,
    type DirectPurchaseAccount,
    type DirectPurchaseCashValidationResult
  } from "@apoteku/core";

  export interface CashSourceDrawerInfo {
    branchId: string;
    isShiftOpen: boolean;
    shiftId: string | null;
    shiftName: string | null;
    cashierName: string | null;
    expectedCash: number;
    startTime: string | null;
  }

  let {
    paymentAccount = $bindable<DirectPurchaseAccount>("KAS_LACI"),
    grandTotal = 0,
    drawerInfo = null,
    isLoadingDrawer = false,
    drawerError = "",
    cashValidation,
    primaryBankHint = "Rekening bank operasional apotek",
    actionWord = "pembelian",
    bankTitle = "Transfer Bank",
    onRefreshDrawer,
    bankSubContent
  }: {
    paymentAccount: DirectPurchaseAccount;
    grandTotal: number;
    drawerInfo: CashSourceDrawerInfo | null;
    isLoadingDrawer: boolean;
    drawerError: string;
    cashValidation: DirectPurchaseCashValidationResult;
    primaryBankHint?: string;
    actionWord?: string;
    bankTitle?: string;
    onRefreshDrawer: () => void;
    bankSubContent?: Snippet;
  } = $props();
</script>

<div class="space-y-2">
  <div class="flex items-center justify-between">
    <span class="font-bold text-slate-800 text-xs">Sumber Dana Pembayaran *</span>
    <button
      type="button"
      onclick={onRefreshDrawer}
      class="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-brand-blue cursor-pointer"
    >
      <RefreshCw class="w-3 h-3 {isLoadingDrawer ? 'animate-spin' : ''}" />
      <span>Refresh Saldo Laci</span>
    </button>
  </div>

  <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
    <!-- 1. KAS LACI KASIR -->
    <button
      type="button"
      onclick={() => (paymentAccount = "KAS_LACI")}
      class="p-3 rounded-xl border text-left transition-all cursor-pointer {paymentAccount === 'KAS_LACI' ? (!cashValidation.allowed && !isLoadingDrawer ? 'border-red-400 bg-red-50/70 ring-2 ring-red-200' : 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-200') : 'border-slate-200 bg-white hover:border-slate-300'}"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="font-bold text-slate-900 flex items-center gap-1.5">
          <Banknote class="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Tunai Laci Kasir</span>
        </span>
      </div>
      <div class="text-[10px] mt-1 {drawerInfo?.isShiftOpen ? 'text-slate-600' : 'text-red-600 font-semibold'}">
        {#if isLoadingDrawer}
          Memeriksa shift &amp; saldo laci...
        {:else if drawerError}
          {drawerError}
        {:else if drawerInfo?.isShiftOpen}
          Shift {drawerInfo.shiftName}
        {:else}
          Shift kasir belum dibuka
        {/if}
      </div>
    </button>

    <!-- 2. KAS BRANKAS -->
    <button
      type="button"
      onclick={() => (paymentAccount = "KAS_BRANKAS")}
      class="p-3 rounded-xl border text-left transition-all cursor-pointer {paymentAccount === 'KAS_BRANKAS' ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-200' : 'border-slate-200 bg-white hover:border-slate-300'}"
    >
      <div class="font-bold text-slate-900 flex items-center gap-1.5">
        <Wallet class="w-4 h-4 text-amber-600 shrink-0" />
        <span>Tunai Brankas</span>
      </div>
      <div class="text-[10px] text-slate-600 mt-1">
        Dana tunai brankas / lainnya
      </div>
    </button>

    <!-- 3. TRANSFER BANK -->
    <button
      type="button"
      onclick={() => (paymentAccount = "BANK_TRANSFER")}
      class="p-3 rounded-xl border text-left transition-all cursor-pointer {paymentAccount === 'BANK_TRANSFER' ? 'border-brand-blue bg-blue-50/70 ring-2 ring-blue-200' : 'border-slate-200 bg-white hover:border-slate-300'}"
    >
      <div class="font-bold text-slate-900 flex items-center gap-1.5">
        <Landmark class="w-4 h-4 text-brand-blue shrink-0" />
        <span class="truncate">{bankTitle}</span>
      </div>
      <div class="text-[10px] text-slate-600 mt-1 truncate">{primaryBankHint}</div>
    </button>
  </div>

  {#if paymentAccount === "BANK_TRANSFER" && bankSubContent}
    {@render bankSubContent()}
  {/if}

  {#if paymentAccount === "KAS_LACI" && !isLoadingDrawer && (drawerError || !cashValidation.allowed)}
    <div class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
      <div class="flex items-start gap-2">
        <AlertCircle class="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <span class="font-semibold">{drawerError || cashValidation.reason}</span>
      </div>
    </div>
  {:else if paymentAccount === "KAS_LACI" && drawerInfo?.isShiftOpen && cashValidation.allowed}
    <div class="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-emerald-800 flex items-center gap-2 text-[11px]">
      <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
      <span>
        Saldo Kas Laci mencukupi. Estimasi sisa saldo laci setelah {actionWord}:
        <strong class="font-mono">{formatRupiah(cashValidation.remainingAfterPurchase ?? 0)}</strong>.
      </span>
    </div>
  {/if}
</div>
