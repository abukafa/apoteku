<script lang="ts">
  import { Clock } from "lucide-svelte";
  import { formatRupiah, getSubscriptionBadgeMeta } from "@apoteku/core";
  import SubscriptionPricingCards, {
    type PricingPlanItem
  } from "$lib/components/SubscriptionPricingCards.svelte";
  import type { ConsolePlan } from "../../types";

  interface Props {
    currentSub: any;
    plans: ConsolePlan[];
    isLoading?: boolean;
    busyId: string | null;
    highlightedPlanCode?: string | null;
    onUpgradePlan: (plan: ConsolePlan) => void;
    onCancelScheduledDowngrade?: () => void;
  }

  let {
    currentSub,
    plans,
    isLoading = false,
    busyId,
    highlightedPlanCode = null,
    onUpgradePlan,
    onCancelScheduledDowngrade
  }: Props = $props();

  const subBadge = $derived(getSubscriptionBadgeMeta(currentSub?.status || "ACTIVE"));

  function handleSelectPlan(plan: PricingPlanItem) {
    const matched = plans.find((p) => p.id === plan.id || p.code === plan.code);
    if (matched) {
      onUpgradePlan(matched);
    }
  }
</script>

<div class="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-5 shadow-sm space-y-4 sm:space-y-5">
  <div class="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 border-b border-slate-100 pb-3.5 sm:pb-4">
    <div class="min-w-0">
      <div class="text-[11px] sm:text-xs font-semibold text-indigo-600 uppercase tracking-wider">Paket Aktif</div>
      <h2 class="text-sm sm:text-base font-bold text-slate-900 mt-0.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span>{currentSub?.planName || (isLoading ? "Memuat paket..." : "Belum Ada Paket")}</span>
        <span
          class="px-2 py-0.5 rounded-full text-[11px] font-semibold border {subBadge.tone === 'amber'
            ? 'bg-amber-50 text-amber-700 border-amber-200'
            : subBadge.tone === 'rose'
              ? 'bg-rose-50 text-rose-700 border-rose-200'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200'}"
        >
          {subBadge.label}
        </span>
        {#if currentSub?.status === "TRIAL" && currentSub?.trialInfo}
          <span class="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Clock class="w-3 h-3" />
            {currentSub.trialInfo.label}
          </span>
        {/if}
        {#if currentSub?.voucherCode || (currentSub?.effectivePricing?.discountAmount || 0) > 0}
          <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Diskon {currentSub.voucherCode ? `[${currentSub.voucherCode}] ` : ""}
            {currentSub.discountType === "PERCENT"
              ? `${Number(currentSub.discountValue || 0)}%`
              : formatRupiah(Number(currentSub.discountValue || 0))}
          </span>
        {/if}
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        {(currentSub?.maxBranches ?? 1) <= 0 ? "Unlimited Cabang" : `Kuota Maks. ${currentSub?.maxBranches ?? 1} Cabang`}
        •
        {#if currentSub?.userQuota}
          {currentSub.userQuota.used}/{currentSub.userQuota.isUnlimited ? "∞" : currentSub.userQuota.max} User Sub-Akun
          {currentSub.userQuota.perBranchLimit > 0 ? `(${currentSub.userQuota.perBranchLimit}/cabang)` : ""}
        {:else if currentSub}
          {(currentSub.userQuotaPerBranch || 0) > 0
            ? `${currentSub.userQuotaPerBranch} User/Cabang`
            : (currentSub.maxUsers || 0) <= 0
              ? "Unlimited User"
              : `Maks. ${currentSub.maxUsers} User`}
        {/if}
        {#if currentSub?.effectivePricing && currentSub?.status !== "TRIAL"}
          • Tagihan: <strong class="text-slate-800">{formatRupiah(currentSub.effectivePricing.finalAmount)}</strong>
          /{currentSub.billingCycle === "ANNUAL" ? "thn" : "bln"}
        {/if}
        {#if currentSub?.currentPeriodEnd}
          • Berlaku s/d {new Date(currentSub.currentPeriodEnd).toLocaleDateString("id-ID")}
        {/if}
      </p>
    </div>
  </div>

  <SubscriptionPricingCards
    mode="console"
    {plans}
    {currentSub}
    {isLoading}
    isAuthenticated={true}
    {busyId}
    {highlightedPlanCode}
    onSelectPlan={handleSelectPlan}
  />

  {#if currentSub?.scheduledPlanId}
    <div class="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div class="text-amber-900">
        <strong>Jadwal Perubahan Paket:</strong> Setelah masa aktif saat ini berakhir
        {currentSub.currentPeriodEnd ? ` (${new Date(currentSub.currentPeriodEnd).toLocaleDateString("id-ID")})` : ""},
        langganan akan beralih ke <strong>{currentSub.scheduledPlanName || "Paket Baru"}</strong>.
      </div>
      {#if onCancelScheduledDowngrade}
        <button
          type="button"
          onclick={onCancelScheduledDowngrade}
          class="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold text-[11px] shrink-0"
        >
          <span class="sm:hidden">Batalkan</span>
          <span class="hidden sm:inline">Batalkan Jadwal</span>
        </button>
      {/if}
    </div>
  {/if}
</div>
