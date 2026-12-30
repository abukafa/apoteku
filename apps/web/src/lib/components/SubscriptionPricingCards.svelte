<script lang="ts">
  import {
    AlertCircle,
    ArrowRight,
    Building2,
    CheckCircle2,
    RefreshCw,
    Sparkles,
    Users,
    Zap
  } from "lucide-svelte";
  import { calculateSubscriptionPricing, evaluatePlanTransition, formatRupiah } from "@apoteku/core";

  export interface PricingPlanItem {
    id: string;
    code: string;
    name: string;
    billingCycle: string;
    pricingModel?: "FLAT" | "PER_BRANCH" | string;
    price: string | number;
    maxBranches: number;
    maxUsers?: number;
    userQuotaPerBranch?: number;
    trialDays?: number;
  }

  type PaidCycle = "MONTHLY" | "ANNUAL" | "LIFETIME";

  interface Props {
    mode: "public" | "console";
    plans: PricingPlanItem[];
    currentSub?: any;
    isAuthenticated?: boolean;
    isLoading?: boolean;
    errorMessage?: string | null;
    onRetry?: () => void;
    busyId?: string | null;
    highlightedPlanCode?: string | null;
    onSelectPlan?: (plan: PricingPlanItem) => void;
  }

  let {
    mode,
    plans = [],
    currentSub = null,
    isAuthenticated = false,
    isLoading = false,
    errorMessage = null,
    onRetry,
    busyId = null,
    highlightedPlanCode = null,
    onSelectPlan
  }: Props = $props();

  let selectedCycle = $state<PaidCycle>("MONTHLY");

  const TIER_ORDER = ["STARTER", "GROWTH", "PRO"] as const;
  const CYCLE_LABELS: Record<PaidCycle, string> = {
    MONTHLY: "Bulanan",
    ANNUAL: "Tahunan",
    LIFETIME: "Seumur Hidup"
  };

  function resolveTierKey(code: string): string {
    const upper = String(code || "").toUpperCase();
    if (upper.startsWith("STARTER")) return "STARTER";
    if (upper.startsWith("GROWTH")) return "GROWTH";
    if (upper.startsWith("PRO")) return "PRO";
    return upper;
  }

  function normalizePaidCycle(cycle: string): PaidCycle | null {
    const upper = String(cycle || "").toUpperCase();
    if (upper === "MONTHLY" || upper === "ANNUAL" || upper === "LIFETIME") return upper;
    return null;
  }

  function buildDynamicPlanMeta(plan: PricingPlanItem): {
    tagline: string;
    badge?: string;
    featured: boolean;
    highlights: string[];
  } {
    const tierKey = resolveTierKey(plan.code);
    const maxBranches = Number(plan.maxBranches ?? 0);
    const maxUsers = Number(plan.maxUsers ?? 0);
    const userQuotaPerBranch = Number(plan.userQuotaPerBranch ?? 0);
    const isPerBranch = String(plan.pricingModel || "FLAT").toUpperCase() === "PER_BRANCH";
    const isUnlimitedBranches = maxBranches <= 0;
    const isMultiBranch = isUnlimitedBranches || maxBranches > 1;

    const branchBullet = isUnlimitedBranches
      ? "Cabang tidak terbatas (Unlimited)"
      : maxBranches === 1
        ? "Maksimal 1 cabang apotek"
        : `Maksimal ${maxBranches} cabang apotek terhubung`;

    const userBullet =
      userQuotaPerBranch > 0
        ? `${userQuotaPerBranch} akun pengguna per cabang aktif`
        : maxUsers <= 0
          ? "Akun pengguna tidak terbatas (Unlimited)"
          : `Maksimal ${maxUsers} akun pengguna${isMultiBranch ? " lintas cabang" : " (staf)"}`;

    const highlights = [branchBullet, userBullet];
    if (isPerBranch) {
      highlights.push("Harga proporsional per cabang aktif");
    } else if (isMultiBranch) {
      highlights.push("Transfer & pengiriman stok antar cabang");
    } else {
      highlights.push("Kasir POS Offline-First & Cetak Struk");
    }

    if (isUnlimitedBranches) {
      highlights.push("Monitoring multi-cabang & prioritas dukungan");
    } else if (isMultiBranch) {
      highlights.push("Laporan Keuangan, PBF, Konsinyasi & SIPNAP");
    } else {
      highlights.push("Kendali Stok FEFO, Opname QR & Resep");
    }

    const tagline = isUnlimitedBranches
      ? "Skala enterprise fleksibel tanpa batas jumlah cabang"
      : maxBranches === 1
        ? "Ideal untuk apotek tunggal dengan operasional digital penuh"
        : `Terbaik untuk apotek berkembang hingga ${maxBranches} cabang`;

    const badge = isUnlimitedBranches
      ? "Unlimited Cabang"
      : tierKey === "GROWTH"
        ? "Paling Populer"
        : undefined;

    return {
      tagline,
      badge,
      featured: tierKey === "GROWTH",
      highlights
    };
  }

  const paidPlans = $derived(
    plans.filter((p) => normalizePaidCycle(p.billingCycle) !== null)
  );

  const availableCycles = $derived.by(() => {
    const present = new Set<PaidCycle>();
    for (const p of paidPlans) {
      const c = normalizePaidCycle(p.billingCycle);
      if (c) present.add(c);
    }
    const ordered: PaidCycle[] = ["MONTHLY", "ANNUAL", "LIFETIME"];
    const found = ordered.filter((c) => present.has(c));
    return found.length > 0 ? found : (["MONTHLY", "ANNUAL"] as PaidCycle[]);
  });

  $effect(() => {
    if (paidPlans.length === 0) return;
    const hasSelected = paidPlans.some((p) => normalizePaidCycle(p.billingCycle) === selectedCycle);
    if (!hasSelected && availableCycles.length > 0) {
      selectedCycle = availableCycles[0];
    }
  });

  const paidPlansForCycle = $derived.by(() => {
    const matching = paidPlans.filter(
      (p) => normalizePaidCycle(p.billingCycle) === selectedCycle
    );
    return [...matching].sort((a, b) => {
      const ia = TIER_ORDER.indexOf(resolveTierKey(a.code) as any);
      const ib = TIER_ORDER.indexOf(resolveTierKey(b.code) as any);
      if (ia !== ib) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      const priceDiff = Number(a.price || 0) - Number(b.price || 0);
      if (priceDiff !== 0) return priceDiff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  });

  const trialPlan = $derived(
    plans.find((p) => String(p.billingCycle || "").toUpperCase() === "TRIAL") || null
  );

  function buildUnifiedCheckoutHref(planCode: string): string {
    const target = `/console/billing?plan=${encodeURIComponent(planCode)}`;
    if (mode === "console" || isAuthenticated) {
      return target;
    }
    return `/login?redirect=${encodeURIComponent(target)}`;
  }

  function resolveCtaLabel(
    plan: PricingPlanItem,
    isCurrentActive: boolean,
    transition: ReturnType<typeof evaluatePlanTransition> | null,
    isScheduledTarget: boolean
  ): string {
    if (busyId === plan.id) return "Memproses...";
    if (isCurrentActive) return "Paket Aktif";
    if (isScheduledTarget) return "Dijadwalkan Akhir Periode";
    if (mode === "public") {
      return isAuthenticated ? "Pilih Paket Ini" : "Mulai Dengan Paket Ini";
    }
    if (transition) {
      return transition.ctaLabel;
    }
    const subStatus = String(currentSub?.status || "").toUpperCase();
    if (!currentSub || subStatus === "TRIAL" || subStatus === "PENDING_PAYMENT") {
      return "Pilih & Bayar";
    }
    return "Upgrade Paket";
  }

  function resolveCycleBadgeLabel(billingCycle: string): string {
    const upper = String(billingCycle || "").toUpperCase();
    if (upper === "ANNUAL") return "Tahunan";
    if (upper === "LIFETIME") return "Seumur Hidup";
    return "Bulanan";
  }

  function resolvePriceUnitSuffix(plan: PricingPlanItem): string {
    const cycle = String(plan.billingCycle || "").toUpperCase();
    if (cycle === "LIFETIME") return "";
    const branchSuffix = String(plan.pricingModel || "FLAT").toUpperCase() === "PER_BRANCH" ? "/cabang" : "";
    const cycleSuffix = cycle === "ANNUAL" ? "/thn" : "/bln";
    return `${branchSuffix}${cycleSuffix}`;
  }

  function handleCardClick(e: MouseEvent, plan: PricingPlanItem, isDisabled: boolean) {
    if (isDisabled) {
      e.preventDefault();
      return;
    }
    if (mode === "console" && onSelectPlan) {
      e.preventDefault();
      onSelectPlan(plan);
    }
  }
</script>

<div class="space-y-6">
  <!-- Cycle Toggle + Trial Banner -->
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    {#if availableCycles.length > 1}
      <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 self-start">
        {#each availableCycles as cycle (cycle)}
          <button
            type="button"
            onclick={() => (selectedCycle = cycle)}
            class="px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer {selectedCycle === cycle
              ? 'bg-white text-[#0b409c] shadow-xs'
              : 'text-slate-500 hover:text-slate-800'}"
          >
            {CYCLE_LABELS[cycle]}
          </button>
        {/each}
      </div>
    {/if}

    {#if mode === "public" && !isAuthenticated && trialPlan}
      {@const trialDaysCount = Number(trialPlan.trialDays || 0)}
      <a
        href="/login?mode=register-tenant&plan={encodeURIComponent(trialPlan.code)}"
        class="inline-flex items-center gap-2 px-4 mt-2 sm:mt-0 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition-colors"
      >
        <Zap class="w-4 h-4 text-emerald-600" />
        <span>
          Atau {trialDaysCount > 0 ? `Coba Gratis ${trialDaysCount} Hari` : trialPlan.name} (Semua Menu)
        </span>
        <ArrowRight class="w-3.5 h-3.5" />
      </a>
    {/if}
  </div>

  {#if isLoading && plans.length === 0}
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
      {#each [1, 2, 3] as skeletonIdx (skeletonIdx)}
        <div class="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 animate-pulse">
          <div class="flex items-center justify-between gap-2">
            <div class="h-5 w-32 bg-slate-200 rounded"></div>
            <div class="h-4 w-16 bg-slate-100 rounded"></div>
          </div>
          <div class="h-3 w-48 bg-slate-100 rounded"></div>
          <div class="h-8 w-40 bg-slate-200 rounded"></div>
          <div class="flex gap-2">
            <div class="h-6 w-28 bg-slate-100 rounded-lg"></div>
            <div class="h-6 w-24 bg-slate-100 rounded-lg"></div>
          </div>
          <div class="space-y-2 pt-3 border-t border-slate-100">
            <div class="h-3 w-full bg-slate-100 rounded"></div>
            <div class="h-3 w-5/6 bg-slate-100 rounded"></div>
            <div class="h-3 w-4/5 bg-slate-100 rounded"></div>
          </div>
          <div class="h-10 w-full bg-slate-200 rounded-xl mt-4"></div>
        </div>
      {/each}
    </div>
  {:else if errorMessage && plans.length === 0}
    <div class="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center space-y-3">
      <div class="w-10 h-10 rounded-xl bg-white border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
        <AlertCircle class="w-5 h-5" />
      </div>
      <div class="space-y-1">
        <h3 class="text-sm font-bold text-rose-900">Gagal Memuat Daftar Paket Langganan</h3>
        <p class="text-xs text-rose-700 max-w-md mx-auto">{errorMessage}</p>
      </div>
      {#if onRetry}
        <button
          type="button"
          onclick={onRetry}
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
        >
          <RefreshCw class="w-3.5 h-3.5" />
          <span>Muat Ulang Paket</span>
        </button>
      {/if}
    </div>
  {:else if paidPlansForCycle.length === 0}
    <div class="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
      Belum ada paket langganan aktif yang tersedia pada tabel paket untuk siklus ini.
    </div>
  {:else}
    <!-- Dynamic Pricing Grid -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
      {#each paidPlansForCycle as plan (plan.id)}
        {@const meta = buildDynamicPlanMeta(plan)}
        {@const subStatus = String(currentSub?.status || "").toUpperCase()}
        {@const isCurrentActive =
          mode === "console" &&
          currentSub?.planId === plan.id &&
          subStatus === "ACTIVE"}
        {@const isHighlighted =
          highlightedPlanCode &&
          highlightedPlanCode.toUpperCase() === String(plan.code).toUpperCase()}
        {@const est =
          mode === "console"
            ? calculateSubscriptionPricing({
                billingCycle: plan.billingCycle,
                unitPrice: Number(plan.price || 0),
                pricingModel: plan.pricingModel || "FLAT",
                branchCount: Math.max(1, Number(currentSub?.branchCount || 1)),
                discountType: currentSub?.discountType || "NONE",
                discountValue: currentSub?.discountValue || 0
              })
            : null}
        {@const transition =
          mode === "console"
            ? evaluatePlanTransition({
                currentPlan: currentSub?.planId
                  ? {
                      id: currentSub.planId,
                      code: currentSub.planCode || "",
                      name: currentSub.planName || "",
                      billingCycle: currentSub.billingCycle || "MONTHLY",
                      pricingModel: currentSub.pricingModel || "FLAT",
                      price: currentSub.price ?? 0,
                      maxBranches: currentSub.maxBranches ?? 1,
                      maxUsers: currentSub.maxUsers ?? 3,
                      userQuotaPerBranch: currentSub.userQuotaPerBranch ?? 0
                    }
                  : null,
                currentStatus: currentSub?.status,
                currentPeriodStart: currentSub?.currentPeriodStart,
                currentPeriodEnd: currentSub?.currentPeriodEnd,
                targetPlan: plan,
                usedBranches: Number(currentSub?.branchCount || 1),
                usedUsers: Number(currentSub?.userCount || 1),
                discountType: currentSub?.discountType || "NONE",
                discountValue: currentSub?.discountValue || 0
              })
            : null}
        {@const isScheduledTarget =
          mode === "console" && Boolean(currentSub?.scheduledPlanId) && currentSub.scheduledPlanId === plan.id}
        {@const isCtaDisabled =
          isCurrentActive || isScheduledTarget || Boolean(transition && !transition.allowed)}

        <div
          class="relative rounded-2xl p-6 flex flex-col justify-between transition-all {isCurrentActive
            ? 'border-2 border-emerald-500 bg-emerald-50/30 shadow-sm'
            : isHighlighted
              ? 'border-2 border-[#1d63d8] bg-blue-50/30 shadow-lg ring-4 ring-blue-500/10'
              : meta.featured
                ? 'border-2 border-[#1d63d8] bg-white shadow-lg shadow-blue-900/5'
                : 'border border-slate-200 bg-white shadow-2xs hover:border-[#1d63d8]/40 hover:shadow-md'}"
        >
          {#if isCurrentActive}
            <span class="absolute -top-3 left-5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white shadow-xs">
              Paket Aktif Saat Ini
            </span>
          {:else if meta.badge}
            <span
              class="absolute -top-3 left-5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shadow-xs {meta.featured
                ? 'bg-gradient-to-r from-[#0b409c] to-[#1d63d8] text-white'
                : 'bg-slate-900 text-white'}"
            >
              <Sparkles class="w-2.5 h-2.5" />
              {meta.badge}
            </span>
          {/if}

          <div class="space-y-4">
            <div>
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-base font-black text-slate-900">{plan.name}</h3>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                  {resolveCycleBadgeLabel(plan.billingCycle)}
                </span>
              </div>
              <p class="text-[11px] text-slate-500 mt-1 leading-relaxed">{meta.tagline}</p>
            </div>

            <div class="pt-1">
              <div class="flex items-baseline gap-1">
                <span class="text-2xl sm:text-3xl font-black text-[#0b409c] tracking-tight">
                  {Number(plan.price) === 0 ? "Gratis" : formatRupiah(Number(plan.price))}
                </span>
                {#if resolvePriceUnitSuffix(plan)}
                  <span class="text-xs font-semibold text-slate-500">
                    {resolvePriceUnitSuffix(plan)}
                  </span>
                {/if}
              </div>

              {#if transition && transition.prorationCredit > 0}
                <div class="mt-1.5 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 text-[11px] text-indigo-800 space-y-0.5">
                  <div>Kredit sisa masa ({transition.remainingDays} hr): <strong>-{formatRupiah(transition.prorationCredit)}</strong></div>
                  <div class="font-bold text-indigo-950">Total Bayar: {formatRupiah(transition.finalPayableAmount)}</div>
                </div>
              {:else if est && est.discountAmount > 0}
                <div class="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                  Tagihan Anda: {formatRupiah(est.finalAmount)} (Hemat {formatRupiah(est.discountAmount)})
                </div>
              {:else if est && String(plan.pricingModel || "FLAT").toUpperCase() === "PER_BRANCH"}
                <div class="mt-1 text-[11px] text-slate-500 font-medium">
                  Estimasi {est.billableBranches} cabang: <strong class="text-slate-800">{formatRupiah(est.finalAmount)}</strong>
                </div>
              {/if}

              {#if transition && !transition.allowed && transition.transitionType === "DOWNGRADE" && transition.blockReason}
                <div class="mt-2 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[10px] text-rose-700 leading-snug">
                  {transition.blockReason}
                </div>
              {/if}
            </div>

            <!-- Quota Chips -->
            <div class="flex flex-wrap gap-2 pt-1 text-[11px] font-semibold">
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f0f5ff] text-[#0b409c]">
                <Building2 class="w-3.5 h-3.5" />
                {plan.maxBranches <= 0 ? "Unlimited Cabang" : `Maks. ${plan.maxBranches} Cabang`}
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                <Users class="w-3.5 h-3.5" />
                {(plan.userQuotaPerBranch || 0) > 0
                  ? `${plan.userQuotaPerBranch} User / Cabang`
                  : (plan.maxUsers || 0) <= 0
                    ? "Unlimited User"
                    : `Maks. ${plan.maxUsers} User`}
              </span>
            </div>

            <ul class="space-y-2 pt-2 border-t border-slate-100">
              {#each meta.highlights as item}
                <li class="flex items-start gap-2 text-xs text-slate-600">
                  <CheckCircle2 class="w-3.5 h-3.5 text-[#10b981] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              {/each}
            </ul>
          </div>

          <a
            href={buildUnifiedCheckoutHref(plan.code)}
            aria-disabled={isCtaDisabled}
            onclick={(e) => handleCardClick(e, plan, isCtaDisabled)}
            class="mt-6 w-full py-2.5 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-all {isCurrentActive
              ? 'bg-emerald-100 text-emerald-700 cursor-default pointer-events-none'
              : isScheduledTarget
                ? 'bg-amber-100 text-amber-800 cursor-default pointer-events-none'
                : transition && !transition.allowed
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed pointer-events-none'
                  : meta.featured
                    ? 'bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white shadow-sm shadow-blue-600/20'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'}"
          >
            <span>{resolveCtaLabel(plan, isCurrentActive, transition, isScheduledTarget)}</span>
            {#if !isCtaDisabled}
              <ArrowRight class="w-3.5 h-3.5" />
            {/if}
          </a>
        </div>
      {/each}
    </div>
  {/if}
</div>
