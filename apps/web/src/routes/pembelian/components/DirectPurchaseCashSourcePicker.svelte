<script lang="ts">
  import { AlertCircle, Banknote, CheckCircle2, Landmark, RefreshCw, Wallet } from "lucide-svelte";
  import { formatRupiah, type DirectPurchaseAccount, type DirectPurchaseCashValidationResult } from "@apoteku/core";
  import type { DrawerBalanceInfo } from "../types";

  let {
    paymentAccount = $bindable<DirectPurchaseAccount>("KAS_LACI"),
    grandTotal = 0,
    drawerInfo = null,
    isLoadingDrawer = false,
    drawerError = "",
    cashValidation,
    primaryBankHint = "Rekening bank operasional apotek",
    onRefreshDrawer
  }: {
    paymentAccount: DirectPurchaseAccount;
    grandTotal: number;
    drawerInfo: DrawerBalanceInfo | null;
    isLoadingDrawer: boolean;
    drawerError: string;
    cashValidation: DirectPurchaseCashValidationResult;
    primaryBankHint?: string;
    onRefreshDrawer: () => void;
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
          <Banknote class="w-4 h-4 text-emerald-600" />
          <span>Tunai — Kas Laci Kasir</span>
        </span>
        {#if drawerInfo?.isShiftOpen}
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold {grandTotal > drawerInfo.expectedCash ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'}">
            {formatRupiah(drawerInfo.expectedCash)}
          </span>
        {:else if !isLoadingDrawer}
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-100 text-red-700">Tutup</span>
        {/if}
      </div>
      <div class="text-[10px] mt-1 {drawerInfo?.isShiftOpen ? 'text-slate-600' : 'text-red-600 font-semibold'}">
        {#if isLoadingDrawer}
          Memeriksa status shift &amp; saldo laci...
        {:else if drawerError}
          {drawerError}
        {:else if drawerInfo?.isShiftOpen}
          {drawerInfo.shiftName} ({drawerInfo.cashierName}) • Otomatis potong laci shift
        {:else}
          Shift kasir cabang belum dibuka (terblokir)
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
        <Wallet class="w-4 h-4 text-amber-600" />
        <span>Tunai — Kas Brankas</span>
      </div>
      <div class="text-[10px] text-slate-600 mt-1">
        Dana tunai brankas / petty cash • Tidak memotong laci shift kasir
      </div>
    </button>

    <!-- 3. TRANSFER BANK -->
    <button
      type="button"
      onclick={() => (paymentAccount = "BANK_TRANSFER")}
      class="p-3 rounded-xl border text-left transition-all cursor-pointer {paymentAccount === 'BANK_TRANSFER' ? 'border-brand-blue bg-blue-50/70 ring-2 ring-blue-200' : 'border-slate-200 bg-white hover:border-slate-300'}"
    >
      <div class="font-bold text-slate-900 flex items-center gap-1.5">
        <Landmark class="w-4 h-4 text-brand-blue" />
        <span>Transfer Bank</span>
      </div>
      <div class="text-[10px] text-slate-600 mt-1 truncate">{primaryBankHint}</div>
    </button>
  </div>

  {#if paymentAccount === "KAS_LACI" && !isLoadingDrawer && !cashValidation.allowed}
    <div class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
      <div class="flex items-start gap-2">
        <AlertCircle class="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <span class="font-semibold">{cashValidation.reason}</span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onclick={() => (paymentAccount = "KAS_BRANKAS")}
          class="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-50 font-bold text-[10px] cursor-pointer"
        >
          Pakai Kas Brankas
        </button>
        <button
          type="button"
          onclick={() => (paymentAccount = "BANK_TRANSFER")}
          class="px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-brand-blue-700 hover:bg-blue-50 font-bold text-[10px] cursor-pointer"
        >
          Pakai Transfer Bank
        </button>
      </div>
    </div>
  {:else if paymentAccount === "KAS_LACI" && drawerInfo?.isShiftOpen && cashValidation.allowed}
    <div class="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-emerald-800 flex items-center gap-2 text-[11px]">
      <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
      <span>
        Saldo Kas Laci mencukupi. Estimasi sisa saldo laci setelah pembelian:
        <strong class="font-mono">{formatRupiah(cashValidation.remainingAfterPurchase ?? 0)}</strong>.
      </span>
    </div>
  {/if}
</div>
