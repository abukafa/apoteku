<script lang="ts">
  import {
    Building2,
    Globe,
    User,
    Mail,
    Lock,
    Phone,
    ArrowRight,
    Eye,
    EyeOff,
    Sparkles
  } from "lucide-svelte";
  import { buildTenantSubdomainUrl, formatRupiah, parseHostContext, validateUsername } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import type { PricingPlanItem } from "$lib/components/SubscriptionPricingCards.svelte";

  interface Props {
    rootDomain: string;
    plans?: PricingPlanItem[];
    selectedPlanCode?: string | null;
    redirectTarget?: string;
    errorMessage?: string;
    successMessage?: string;
  }

  let {
    rootDomain = "apoteku.id",
    plans = [],
    selectedPlanCode = null,
    redirectTarget = "/console/billing",
    errorMessage = $bindable(""),
    successMessage = $bindable("")
  }: Props = $props();

  let pharmacyName = $state("");
  let subdomain = $state("");
  let ownerName = $state("");
  let ownerEmail = $state("");
  let ownerUsername = $state("");
  let ownerPassword = $state("");
  let phone = $state("");
  let showPassword = $state(false);
  let isSubmitting = $state(false);
  let subdomainEdited = $state(false);

  const cleanSub = $derived(
    subdomain
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
  );
  const cleanUser = $derived(ownerUsername.trim().toLowerCase().replace(/[^a-z0-9._-]/g, ""));
  const trialPlan = $derived(
    plans.find((p) => String(p.billingCycle || "").toUpperCase() === "TRIAL") || null
  );
  const trialDays = $derived(
    trialPlan?.trialDays && Number(trialPlan.trialDays) > 0 ? Number(trialPlan.trialDays) : 0
  );
  const normalizedSelectedCode = $derived((selectedPlanCode || "").trim().toUpperCase());
  const matchedSelectedPlan = $derived(
    normalizedSelectedCode
      ? plans.find((p) => String(p.code || "").toUpperCase() === normalizedSelectedCode) || null
      : null
  );
  const effectivePlanCode = $derived(
    normalizedSelectedCode || trialPlan?.code || plans[0]?.code || ""
  );
  const activePlan = $derived(matchedSelectedPlan || trialPlan || plans[0] || null);
  const isTrialStart = $derived(
    activePlan
      ? String(activePlan.billingCycle || "").toUpperCase() === "TRIAL"
      : !normalizedSelectedCode || normalizedSelectedCode.startsWith("TRIAL")
  );
  const activePlanQuotaSummary = $derived.by(() => {
    if (!activePlan) return "";
    const branchLabel =
      Number(activePlan.maxBranches ?? 0) <= 0
        ? "unlimited cabang"
        : `maks. ${activePlan.maxBranches} cabang`;
    const userLabel =
      Number(activePlan.userQuotaPerBranch || 0) > 0
        ? `${activePlan.userQuotaPerBranch} user/cabang`
        : Number(activePlan.maxUsers || 0) <= 0
          ? "unlimited user"
          : `${activePlan.maxUsers} user`;
    return `${branchLabel} & ${userLabel}`;
  });

  function handleNameInput(val: string) {
    pharmacyName = val;
    if (!subdomainEdited) {
      subdomain = val
        .toLowerCase()
        .replace(/^apotek\s+/i, "")
        .replace(/[^a-z0-9]+/g, "")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32);
    }
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    errorMessage = "";
    successMessage = "";

    if (pharmacyName.trim().length < 3) {
      errorMessage = "Nama apotek minimal 3 karakter.";
      return;
    }
    if (cleanSub.length < 3) {
      errorMessage = "Subdomain apotek minimal 3 karakter huruf kecil/angka/strip.";
      return;
    }
    if (!ownerName.trim()) {
      errorMessage = "Nama lengkap pemilik apotek wajib diisi.";
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail.trim())) {
      errorMessage = "Format email pemilik tidak valid.";
      return;
    }
    const uCheck = validateUsername(cleanUser);
    if (!uCheck.valid) {
      errorMessage = uCheck.error || "Format username tidak valid.";
      return;
    }
    if (ownerPassword.trim().length < 6) {
      errorMessage = "Password akun minimal 6 karakter.";
      return;
    }

    isSubmitting = true;
    try {
      const res = await api.auth.registerTenant({
        pharmacyName: pharmacyName.trim(),
        subdomain: cleanSub,
        planCode: effectivePlanCode || undefined,
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim().toLowerCase(),
        ownerUsername: cleanUser,
        ownerPassword: ownerPassword.trim(),
        phone: phone.trim() || undefined
      });

      if (res?.success && res.data?.handoffCode && res.data?.redirectSubdomain) {
        successMessage =
          res.message || "Apotek berhasil didaftarkan! Membuka ruang kerja & pembayaran...";

        const hostCtx = parseHostContext(window.location.host);
        const defaultTarget = isTrialStart
          ? "/store"
          : `/console/billing?plan=${encodeURIComponent(effectivePlanCode)}`;
        const targetPath = redirectTarget?.startsWith("/console/billing")
          ? redirectTarget
          : defaultTarget;
        const sep = targetPath.includes("?") ? "&" : "?";
        const fullTargetPath = `${targetPath}${sep}handoff=${encodeURIComponent(res.data.handoffCode)}`;

        const redirectUrl = buildTenantSubdomainUrl(
          res.data.redirectSubdomain,
          fullTargetPath,
          hostCtx
        );

        setTimeout(() => {
          window.location.href = redirectUrl;
        }, 300);
      } else {
        errorMessage = res?.error || "Gagal mendaftarkan apotek baru. Silakan periksa kembali data Anda.";
        isSubmitting = false;
      }
    } catch (err: any) {
      errorMessage = err?.message || "Terjadi kesalahan saat mendaftarkan apotek.";
      isSubmitting = false;
    }
  }
</script>

<form onsubmit={handleSubmit} class="space-y-3 text-xs">
  <div class="rounded-2xl bg-indigo-50/80 border border-indigo-200/80 p-3 flex items-start gap-2.5">
    <Sparkles class="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
    <div class="text-[11px] text-indigo-900 leading-relaxed">
      {#if isTrialStart}
        <strong>{activePlan?.name || "Uji Coba Gratis"}:</strong> Semua fitur toko (POS, Stok, Resep, Laporan) aktif{trialDays > 0 ? ` selama ${trialDays} hari` : ""}{activePlanQuotaSummary ? ` (${activePlanQuotaSummary})` : ""}.
      {:else if activePlan}
        Paket pilihan: <strong>{activePlan.name}</strong>
        {#if Number(activePlan.price || 0) > 0}
          ({formatRupiah(Number(activePlan.price))}{String(activePlan.pricingModel || "FLAT").toUpperCase() === "PER_BRANCH" ? "/cabang" : ""}{String(activePlan.billingCycle || "").toUpperCase() === "ANNUAL" ? "/thn" : String(activePlan.billingCycle || "").toUpperCase() === "LIFETIME" ? "" : "/bln"})
        {/if}.
        Setelah mendaftar Anda langsung diarahkan ke pembayaran{trialDays > 0 ? ` (plus uji coba gratis ${trialDays} hari)` : ""}.
      {:else}
        Paket pilihan: <strong class="font-mono">{effectivePlanCode || "Default"}</strong>. Setelah mendaftar Anda langsung diarahkan ke halaman billing &amp; pembayaran.
      {/if}
    </div>
  </div>

  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <div>
      <label for="rt-name" class="block font-semibold text-slate-700 mb-1">Nama Apotek</label>
      <div class="relative">
        <Building2 class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="rt-name"
          type="text"
          value={pharmacyName}
          oninput={(e) => handleNameInput((e.currentTarget as HTMLInputElement).value)}
          placeholder="Apotek Sehat Mandiri"
          required
          class="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8]"
        />
      </div>
    </div>

    <div>
      <label for="rt-sub" class="block font-semibold text-slate-700 mb-1">Alamat Subdomain Portal</label>
      <div class="flex items-center">
        <div class="relative flex-1">
          <Globe class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="rt-sub"
            type="text"
            bind:value={subdomain}
            oninput={() => (subdomainEdited = true)}
            placeholder="sehatmandiri"
            required
            class="w-full pl-9 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-l-xl font-mono text-[11px] focus:bg-white focus:outline-none focus:border-[#1d63d8]"
          />
        </div>
        <span class="px-2.5 py-2 bg-slate-100 border border-l-0 border-slate-200 rounded-r-xl text-[11px] text-slate-500 font-mono">
          .{rootDomain}
        </span>
      </div>
    </div>
  </div>

  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <div>
      <label for="rt-owner" class="block font-semibold text-slate-700 mb-1">Nama Pemilik (Owner)</label>
      <div class="relative">
        <User class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="rt-owner"
          type="text"
          bind:value={ownerName}
          placeholder="apt. Budi Santoso"
          required
          class="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#1d63d8]"
        />
      </div>
    </div>

    <div>
      <label for="rt-phone" class="block font-semibold text-slate-700 mb-1">No. WhatsApp (Opsional)</label>
      <div class="relative">
        <Phone class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="rt-phone"
          type="tel"
          bind:value={phone}
          placeholder="08123456789"
          class="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#1d63d8]"
        />
      </div>
    </div>
  </div>

  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <div>
      <label for="rt-email" class="block font-semibold text-slate-700 mb-1">Email Akun Owner</label>
      <div class="relative">
        <Mail class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="rt-email"
          type="email"
          bind:value={ownerEmail}
          placeholder="owner@email.com"
          required
          class="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#1d63d8]"
        />
      </div>
    </div>

    <div>
      <label for="rt-user" class="block font-semibold text-slate-700 mb-1">Username Owner</label>
      <input
        id="rt-user"
        type="text"
        bind:value={ownerUsername}
        placeholder="owner_sehat"
        required
        class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:bg-white focus:outline-none focus:border-[#1d63d8]"
      />
    </div>
  </div>

  <div>
    <label for="rt-pass" class="block font-semibold text-slate-700 mb-1">Password Akun (min. 6 karakter)</label>
    <div class="relative">
      <Lock class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        id="rt-pass"
        type={showPassword ? "text" : "password"}
        bind:value={ownerPassword}
        placeholder="Minimal 6 karakter"
        required
        minlength="6"
        class="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#1d63d8]"
      />
      <button
        type="button"
        onclick={() => (showPassword = !showPassword)}
        class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
        title={showPassword ? "Sembunyikan password" : "Lihat password"}
      >
        {#if showPassword}
          <EyeOff class="w-3.5 h-3.5" />
        {:else}
          <Eye class="w-3.5 h-3.5" />
        {/if}
      </button>
    </div>
  </div>

  <button
    type="submit"
    disabled={isSubmitting}
    class="w-full flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-blue-600/20 cursor-pointer"
  >
    {#if isSubmitting}
      <span class="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
      <span>Menyiapkan Portal Apotek Anda...</span>
    {:else}
      <span>
        {#if isTrialStart}
          {trialDays > 0 ? `Daftar & Mulai Uji Coba Gratis ${trialDays} Hari` : `Daftar & Mulai ${activePlan?.name || "Uji Coba Gratis"}`}
        {:else}
          Daftar &amp; Lanjut ke Pembayaran
        {/if}
      </span>
      <ArrowRight class="w-4 h-4" />
    {/if}
  </button>
</form>
