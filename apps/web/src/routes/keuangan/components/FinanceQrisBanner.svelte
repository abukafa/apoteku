<script lang="ts">
  import { ArrowDownLeft } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

<div class="bg-gradient-to-r from-[#0c2e7a] to-[#1d63d8] text-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
  <div class="space-y-1">
    <div class="flex items-center gap-2">
      <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
      <span class="text-[11px] font-bold uppercase tracking-wider text-blue-100">Settlement Saldo QRIS (Xendit)</span>
    </div>
    <div class="text-xl sm:text-2xl font-black font-mono">
      {formatRupiah(finance.qrisBalance)}
    </div>
    <div class="text-xs text-blue-100/80">
      Rekening Tujuan: <span class="block md:inline"><strong>{tenantStore.primaryBankAccount.bank} {tenantStore.primaryBankAccount.accountNumber}</strong> ({tenantStore.primaryBankAccount.accountHolder})</span>
    </div>
  </div>

  <button
    type="button"
    onclick={() => {
      finance.payoutAmount = finance.qrisBalance;
      finance.isPayoutModalOpen = true;
    }}
    disabled={finance.qrisBalance <= 0}
    class="px-4 py-2 rounded-xl bg-white hover:bg-blue-50 text-[#0c2e7a] font-bold text-xs shadow-md transition-all disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
  >
    <ArrowDownLeft class="w-4 h-4 text-emerald-600" />
    <span>Tarik Dana Sekarang</span>
  </button>
</div>
