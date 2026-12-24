<script lang="ts">
  import { ArrowRight, CheckCircle2, Sparkles, Building2, Users, Zap } from "lucide-svelte";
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

  interface Props {
    mode: "public" | "console";
    plans: PricingPlanItem[];
    currentSub?: any;
    isAuthenticated?: boolean;
    busyId?: string | null;
    highlightedPlanCode?: string | null;
    onSelectPlan?: (plan: PricingPlanItem) => void;
  }

  let {
    mode,
    plans = [],
    currentSub = null,
    isAuthenticated = false,
    busyId = null,
    highlightedPlanCode = null,
    onSelectPlan
  }: Props = $props();

  let selectedCycle = $state<"MONTHLY" | "ANNUAL">("MONTHLY");

  const TIER_ORDER = ["STARTER", "GROWTH", "PRO"] as const;

  const TIER_META: Record<
    string,
    {
      title: string;
      tagline: string;
      badge?: string;
      featured?: boolean;
      highlights: string[];
    }
  > = {
    STARTER: {
      title: "Starter",
      tagline: "Ideal untuk apotek tunggal yang baru digitalisasi penuh",
      highlights: [
        "Maksimal 1 cabang apotek",
        "Maksimal 3 akun pengguna (staf)",
        "Kasir POS Offline-First & Cetak Struk",
        "Kendali Stok FEFO, Opname QR & Resep"
      ]
    },
    GROWTH: {
      title: "Growth",
      tagline: "Terbaik untuk jaringan apotek berkembang hingga 5 cabang",
      badge: "Paling Populer",
      featured: true,
      highlights: [
        "Maksimal 5 cabang apotek terhubung",
        "Maksimal 15 akun pengguna lintas cabang",
        "Transfer & pengiriman stok antar cabang",
        "Laporan Keuangan, PBF, Konsinyasi & SIPNAP"
      ]
    },
    PRO: {
      title: "Pro",
      tagline: "Skala enterprise fleksibel tanpa batas jumlah cabang",
      badge: "Unlimited Cabang",
      highlights: [
        "Cabang tidak terbatas (Unlimited)",
        "3 akun pengguna per cabang aktif",
        "Harga proporsional per cabang aktif",
        "Monitoring multi-cabang & prioritas dukungan"
      ]
    }
  };

  function resolveTierKey(code: string): string {
    const upper = String(code || "").toUpperCase();
    if (upper.startsWith("STARTER")) return "STARTER";
    if (upper.startsWith("GROWTH")) return "GROWTH";
    if (upper.startsWith("PRO")) return "PRO";
    return upper;
  }

  const paidPlansForCycle = $derived.by(() => {
    const nonTrial = plans.filter((p) => String(p.billingCycle || "").toUpperCase() !== "TRIAL");
    const matching = nonTrial.filter(
      (p) => String(p.billingCycle || "").toUpperCase() === selectedCycle
    );
    return matching.sort((a, b) => {
      const ia = TIER_ORDER.indexOf(resolveTierKey(a.code) as any);
      const ib = TIER_ORDER.indexOf(resolveTierKey(b.code) as any);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  });

  const extraCustomPlans = $derived(
    plans.filter((p) => {
      const cycle = String(p.billingCycle || "").toUpperCase();
      const key = resolveTierKey(p.code);
      return cycle !== "TRIAL" && !TIER_ORDER.includes(key as any) && cycle === selectedCycle;
    })
  );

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
    <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 self-start">
      <button
        type="button"
        onclick={() => (selectedCycle = "MONTHLY")}
        class="px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer {selectedCycle === 'MONTHLY'
          ? 'bg-white text-[#0b409c] shadow-xs'
          : 'text-slate-500 hover:text-slate-800'}"
      >
        Bulanan
      </button>
      <button
        type="button"
        onclick={() => (selectedCycle = "ANNUAL")}
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer {selectedCycle === 'ANNUAL'
          ? 'bg-white text-[#0b409c] shadow-xs'
          : 'text-slate-500 hover:text-slate-800'}"
      >
        <span>Tahunan</span>
        <span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-700">
          Hemat 2 Bulan
        </span>
      </button>
    </div>

    {#if mode === "public" && !isAuthenticated}
      <a
        href="/login?mode=register-tenant&plan={encodeURIComponent(trialPlan?.code || 'TRIAL_3D')}"
        class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition-colors"
      >
        <Zap class="w-4 h-4 text-emerald-600" />
        <span>Atau Coba Gratis 3 Hari Penuh (Semua Menu)</span>
        <ArrowRight class="w-3.5 h-3.5" />
      </a>
    {/if}
  </div>

  <!-- 3-Tier Pricing Grid -->
  <div class="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
    {#each [...paidPlansForCycle, ...extraCustomPlans] as plan (plan.id)}
      {@const tierKey = resolveTierKey(plan.code)}
      {@const meta = TIER_META[tierKey]}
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
            : meta?.featured
              ? 'border-2 border-[#1d63d8] bg-white shadow-lg shadow-blue-900/5'
              : 'border border-slate-200 bg-white shadow-2xs hover:border-[#1d63d8]/40 hover:shadow-md'}"
      >
        {#if isCurrentActive}
          <span class="absolute -top-3 left-5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white shadow-xs">
            Paket Aktif Saat Ini
          </span>
        {:else if meta?.badge}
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
              <h3 class="text-base font-black text-slate-900">{meta?.title || plan.name}</h3>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                {plan.billingCycle === "ANNUAL" ? "Tahunan" : "Bulanan"}
              </span>
            </div>
            {#if meta?.tagline}
              <p class="text-[11px] text-slate-500 mt-1 leading-relaxed">{meta.tagline}</p>
            {/if}
          </div>

          <div class="pt-1">
            <div class="flex items-baseline gap-1">
              <span class="text-2xl sm:text-3xl font-black text-[#0b409c] tracking-tight">
                {Number(plan.price) === 0 ? "Gratis" : formatRupiah(Number(plan.price))}
              </span>
              <span class="text-xs font-semibold text-slate-500">
                {plan.pricingModel === "PER_BRANCH" ? "/cabang" : ""}/{plan.billingCycle === "ANNUAL" ? "thn" : "bln"}
              </span>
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
            {:else if est && plan.pricingModel === "PER_BRANCH"}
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
                : `Maks. ${plan.maxUsers || 3} User`}
            </span>
          </div>

          {#if meta?.highlights}
            <ul class="space-y-2 pt-2 border-t border-slate-100">
              {#each meta.highlights as item}
                <li class="flex items-start gap-2 text-xs text-slate-600">
                  <CheckCircle2 class="w-3.5 h-3.5 text-[#10b981] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              {/each}
            </ul>
          {/if}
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
                : meta?.featured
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
</div>
