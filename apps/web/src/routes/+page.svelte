<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import {
    ArrowRight,
    BarChart3,
    CheckCircle2,
    FileText,
    Monitor,
    Package,
    QrCode,
    Quote,
    ShoppingBag,
    Store,
    Zap
  } from "lucide-svelte";
  import { parseHostContext } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { resolveDomainContextWithFallback } from "$lib/stores/domainCache";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import WelcomeNavbar from "$lib/components/welcome/WelcomeNavbar.svelte";
  import WelcomeAppShowcase from "$lib/components/welcome/WelcomeAppShowcase.svelte";
  import WelcomeManualSection from "$lib/components/welcome/WelcomeManualSection.svelte";
  import WelcomeFooter from "$lib/components/welcome/WelcomeFooter.svelte";
  import BlockedSubdomainScreen from "$lib/components/ui/BlockedSubdomainScreen.svelte";
  import SubscriptionPricingCards, {
    type PricingPlanItem
  } from "$lib/components/SubscriptionPricingCards.svelte";

  let publicPlans = $state<PricingPlanItem[]>([]);
  let isLoadingPlans = $state(true);
  let plansError = $state<string | null>(null);

  const trialPlan = $derived(
    publicPlans.find((p) => String(p.billingCycle || "").toUpperCase() === "TRIAL") || null
  );
  const trialDays = $derived(
    trialPlan?.trialDays && Number(trialPlan.trialDays) > 0 ? Number(trialPlan.trialDays) : 0
  );
  const paidPlanNames = $derived.by(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const p of publicPlans) {
      if (String(p.billingCycle || "").toUpperCase() === "TRIAL") continue;
      const cleanName = String(p.name || "").replace(/\s*\([^)]*\)\s*$/, "").trim() || p.name;
      if (cleanName && !seen.has(cleanName.toLowerCase())) {
        seen.add(cleanName.toLowerCase());
        names.push(cleanName);
      }
    }
    return names;
  });

  async function loadPublicPlans() {
    isLoadingPlans = true;
    plansError = null;
    try {
      const res = await api.auth.getPublicPlans();
      if (res?.success && Array.isArray(res.data)) {
        publicPlans = res.data;
      } else {
        publicPlans = [];
        plansError = res?.error || "Gagal memuat paket langganan dari database.";
      }
    } catch (err: any) {
      publicPlans = [];
      plansError = err?.message || "Tidak dapat terhubung ke server untuk memuat paket langganan.";
    } finally {
      isLoadingPlans = false;
    }
  }

  const initialHostCtx =
    typeof window !== "undefined" ? parseHostContext(window.location.host) : null;

  let subdomainGateState = $state<"welcome" | "checking" | "blocked" | "unreachable">(
    initialHostCtx?.isSubdomain ? "checking" : "welcome"
  );
  let blockedMeta = $state<{
    subdomain: string | null;
    rootDomain: string;
    rootOrigin: string;
    errorDetail?: string;
  }>({
    subdomain: initialHostCtx?.subdomain || null,
    rootDomain: initialHostCtx?.rootDomain || "apoteku.id",
    rootOrigin: initialHostCtx?.rootOrigin || "https://apoteku.id",
    errorDetail: ""
  });

  async function evaluateRootGate() {
    if (typeof window === "undefined") return;
    const hostCtx = parseHostContext(window.location.host);
    if (!hostCtx.isSubdomain) {
      subdomainGateState = "welcome";
      return;
    }

    subdomainGateState = "checking";
    const outcome = await resolveDomainContextWithFallback(window.location.host);

    if (outcome.status === "blocked") {
      blockedMeta = {
        subdomain: outcome.data.subdomain || hostCtx.subdomain,
        rootDomain: outcome.data.rootDomain || hostCtx.rootDomain,
        rootOrigin: outcome.data.rootOrigin || hostCtx.rootOrigin
      };
      subdomainGateState = "blocked";
      return;
    }

    if (outcome.status === "unreachable") {
      blockedMeta = {
        subdomain: outcome.data.subdomain || hostCtx.subdomain,
        rootDomain: outcome.data.rootDomain || hostCtx.rootDomain,
        rootOrigin: outcome.data.rootOrigin || hostCtx.rootOrigin,
        errorDetail: outcome.errorMessage
      };
      subdomainGateState = "unreachable";
      return;
    }

    if (!outcome.data.isRootDomain && outcome.data.isValidTenant) {
      goto("/login", { replaceState: true });
      return;
    }

    subdomainGateState = "welcome";
  }

  function scrollToHashTarget(hash: string) {
    if (typeof window === "undefined" || !hash || !hash.startsWith("#")) return false;
    const id = decodeURIComponent(hash.slice(1));
    if (!id) return false;
    const target = document.getElementById(id);
    if (!target) return false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    if (window.location.hash !== hash) {
      window.history.replaceState(null, "", hash);
    }
    return true;
  }

  function handleWelcomeAnchorClick(e: MouseEvent) {
    const anchor = (e.target as HTMLElement | null)?.closest("a[href^='#']") as HTMLAnchorElement | null;
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (href && scrollToHashTarget(href)) {
      e.preventDefault();
    }
  }

  onMount(() => {
    document.documentElement.classList.add("welcome-smooth-scroll");
    document.addEventListener("click", handleWelcomeAnchorClick);
    void (async () => {
      await evaluateRootGate();
      if (subdomainGateState === "welcome") {
        if (window.location.hash) requestAnimationFrame(() => scrollToHashTarget(window.location.hash));
        await loadPublicPlans();
      }
    })();
    return () => {
      document.documentElement.classList.remove("welcome-smooth-scroll");
      document.removeEventListener("click", handleWelcomeAnchorClick);
    };
  });

  let workspaceHref = $derived(authStore.user ? authStore.getDefaultRoute() : "/login");

  const trustPillars = [
    { name: "BPOM CDOB", sub: "Audit Kartu Stok" },
    { name: "SIPNAP", sub: "Kemenkes RI" },
    { name: "FEFO Engine", sub: "Kendali Batch" },
    { name: "Dexie.js v4", sub: "POS Offline-First" },
    { name: "ESC/POS", sub: "Thermal & Drawer" }
  ];

  const featureCards = [
    {
      title: "Kasir POS Offline-First",
      desc: "Transaksi tetap berjalan di browser walau internet terputus, otomatis sinkron saat terhubung kembali.",
      href: "/store/pos",
      icon: Monitor
    },
    {
      title: "Stok Multi-Satuan & FEFO",
      desc: "Konversi otomatis Box ke Tablet, alokasi batch kadaluarsa terdekat, dan kartu stok double-entry.",
      href: "/store/stok",
      icon: Package
    },
    {
      title: "Stok Opname QR Mobile",
      desc: "Hitung fisik rak via kamera smartphone tanpa mengganggu pelayanan kasir di depan.",
      href: "/store/stok/opname",
      icon: QrCode
    },
    {
      title: "Pelayanan Resep & Etiket",
      desc: "Skrining resep klinis, peracikan, kalkulasi Tuslah/Embalase, dan cetak etiket Putih/Biru.",
      href: "/store/pelayanan",
      icon: FileText
    },
    {
      title: "Pembelian PBF & Konsinyasi",
      desc: "Surat Pesanan resmi 4 rangkap, penerimaan faktur multi-batch, dan bagi hasil barang titipan.",
      href: "/store/pembelian",
      icon: ShoppingBag
    },
    {
      title: "Keuangan, Audit & SIPNAP",
      desc: "Rekonsiliasi laci shift kasir, buku kas harian, piutang/hutang, dan laporan Narkotika/Psikotropika.",
      href: "/store/laporan",
      icon: BarChart3
    }
  ];

  const benefitPoints = [
    {
      title: "Tingkatkan Kecepatan Pelayanan Kasir",
      desc: "Pencarian obat di bawah 1 milidetik dari cache lokal, shortcut keyboard F2–F12, serta cetak struk langsung."
    },
    {
      title: "Kendali Penuh Batch & Kadaluarsa",
      desc: "Cegah kerugian obat kedaluwarsa dengan pengingat Near-ED 60 hari dan pemotongan stok FEFO otomatis."
    },
    {
      title: "Skala Multi-Cabang & Multi-Portal",
      desc: "Isolasi hak akses per cabang di /store, setting dan maintenance tenant dan user di /console."
    }
  ];

  const roleHighlights = [
    {
      quote: "Skrining resep, penentuan dosis racikan, hingga pelaporan bulanan SIPNAP Narkotika & Psikotropika tersusun rapi dalam satu alur.",
      roleName: "Apoteker (APA / TTK)",
      focus: "Pelayanan Klinis & Kepatuhan BPOM",
      initials: "AP",
      badgeClass: "bg-[#e0ebff] text-[#0b409c]"
    },
    {
      quote: "Saat koneksi internet apotek melambat pada jam sibuk, transaksi kasir POS tetap responsif karena tersimpan aman di penyimpanan lokal.",
      roleName: "Kasir Operasional",
      focus: "Terminal Kasir POS & Tutup Shift",
      initials: "KS",
      badgeClass: "bg-emerald-50 text-[#10b981]"
    },
    {
      quote: "Hitung fisik rak lewat QR Opname HP, pantau faktur PBF jatuh tempo, serta rekonsiliasi selisih kas menjadi jauh lebih transparan.",
      roleName: "Gudang & Keuangan",
      focus: "Inventori, Pengadaan & Arus Kas",
      initials: "GK",
      badgeClass: "bg-rose-50 text-[#df1c2d]"
    }
  ];
</script>

<svelte:head>
  <title>apoteku.id &bull; Sistem Apotek Digital</title>
</svelte:head>

{#if subdomainGateState === "checking"}
  <div class="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-white">
    <div class="w-10 h-10 border-4 border-white/20 border-t-emerald-400 rounded-full animate-spin mb-3"></div>
    <p class="text-xs font-medium text-slate-300">Mengarahkan ke portal apotek...</p>
  </div>
{:else if subdomainGateState === "blocked" || subdomainGateState === "unreachable"}
  <BlockedSubdomainScreen
    variant={subdomainGateState}
    subdomain={blockedMeta.subdomain}
    rootDomain={blockedMeta.rootDomain}
    rootOrigin={blockedMeta.rootOrigin}
    errorDetail={blockedMeta.errorDetail}
    onRetry={evaluateRootGate}
  />
{:else}
<div class="min-h-screen bg-white text-slate-800 flex flex-col">
  <WelcomeNavbar />

  <main class="flex-1">
    <!-- 1. HERO SECTION (2-COLUMN SAAS LAYOUT) -->
    <section id="home" class="scroll-mt-20 relative overflow-hidden bg-gradient-to-b from-white via-[#f8faff] to-white pt-10 pb-14 sm:pt-14 sm:pb-20">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <!-- Left Copy -->
        <div class="lg:col-span-5 space-y-5">
          <h1 class="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 leading-[1.12]">
            Kelola Apotek.<br />
            Cepat &amp; Akurat.<br />
            <span class="bg-gradient-to-r from-[#0b409c] via-[#1d63d8] to-[#10b981] bg-clip-text text-transparent">
              Tumbuh Bersama.
            </span>
          </h1>

          <p class="text-sm text-slate-600 leading-relaxed max-w-md">
            Platform manajemen apotek terpadu menggabungkan kasir POS offline-first, kendali batch FEFO, pelayanan resep, stok opname interaktif, hingga laporan SIPNAP.
          </p>

          <div class="flex flex-wrap items-center gap-3 pt-1">
            {#if authStore.user}
              <a
                href={workspaceHref}
                class="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-md shadow-blue-600/20 transition-all"
              >
                <Store class="w-4 h-4" />
                <span>Masuk</span>
                <ArrowRight class="w-4 h-4" />
              </a>
            {:else}
              <a
                href={trialPlan
                  ? `/login?mode=register-tenant&plan=${encodeURIComponent(trialPlan.code)}`
                  : "/login?mode=register-tenant"}
                class="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#10b981] to-[#059669] hover:opacity-95 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all"
              >
                <Zap class="w-4 h-4" />
                <span>
                  {#if trialPlan}
                    {trialDays > 0 ? `Coba Gratis ${trialDays} Hari` : trialPlan.name}
                  {:else}
                    Daftar Baru
                  {/if}
                </span>
                <ArrowRight class="w-4 h-4" />
              </a>
            {/if}

            <a
              href="#penawaran"
              class="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold shadow-2xs transition-all"
            >
              <span>Lihat Penawaran</span>
            </a>
          </div>

          <p class="text-[11px] font-medium text-slate-400">
            Mendukung Multi-Cabang &bull; Offline-First &bull; Audit BPOM
          </p>
        </div>

        <!-- Right Visual Mockup (Laptop + Tablet App Screens) -->
        <div class="lg:col-span-7 flex items-center justify-center relative group">
          <div class="absolute inset-x-10 bottom-4 h-16 rounded-full bg-[#023075]/15 blur-2xl group-hover:bg-[#1d63d8]/25 group-hover:scale-105 transition-all duration-500 ease-out pointer-events-none"></div>
          <img
            src="/img/mockup/hero-devices.png"
            alt="Tampilan Dashboard Store dan Kasir POS apoteku.id"
            class="relative z-10 w-full max-w-[600px] h-auto object-contain drop-shadow-[0_20px_32px_rgba(2,48,117,0.18)] group-hover:-translate-y-2 group-hover:scale-[1.02] group-hover:drop-shadow-[0_30px_48px_rgba(11,64,156,0.28)] transition-all duration-500 ease-out will-change-transform"
          />
        </div>
      </div>
    </section>

    <!-- 2. TRUST / STANDARDS STRIP -->
    <section class="border-y border-slate-100 bg-white py-8">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
        <div class="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          Dirancang Sesuai Standar Operasional &amp; Kepatuhan Farmasi
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-6 items-center">
          {#each trustPillars as item}
            <div class="flex flex-col items-center justify-center opacity-80 hover:opacity-100 transition-opacity">
              <span class="text-base sm:text-lg font-black tracking-tight text-slate-700">{item.name}</span>
              <span class="text-[11px] font-semibold text-slate-400">{item.sub}</span>
            </div>
          {/each}
        </div>
      </div>
    </section>

    <!-- 3. ASYMMETRIC FEATURES GRID -->
    <section id="fitur" class="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <!-- Left Intro -->
        <div class="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#1d63d8]">
            FITUR UTAMA
          </div>
          <h2 class="text-2xl sm:text-3xl font-black text-slate-900 leading-tight">
            Dirancang Khusus untuk Tim Apotek
          </h2>
          <p class="text-xs sm:text-sm text-slate-500 leading-relaxed">
            Setiap modul di dalam ruang kerja <span class="font-mono font-bold text-[#0b409c]">/store</span> terhubung secara otomatis sehingga stok, resep, dan pembukuan keuangan selalu sinkron.
          </p>
          <div class="pt-1 space-y-2">
            <a
              href={workspaceHref}
              class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all"
            >
              <span>Jelajahi Portal Store</span>
              <ArrowRight class="w-4 h-4" />
            </a>
            <div class="text-[11px] text-slate-400">
              Akses cabang &amp; peran user terpisah.
            </div>
          </div>
        </div>

        <!-- Right 3x2 Feature Cards -->
        <div class="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {#each featureCards as feat}
            <a
              href={authStore.user ? feat.href : "/login"}
              class="group bg-white rounded-2xl border border-slate-200/80 p-5 hover:border-[#1d63d8]/40 hover:shadow-lg hover:shadow-blue-900/5 transition-all flex flex-col gap-3"
            >
              <div class="w-10 h-10 rounded-xl bg-[#f0f5ff] border border-[#e0ebff] text-[#1d63d8] group-hover:bg-[#1d63d8] group-hover:text-white flex items-center justify-center transition-colors">
                <feat.icon class="w-5 h-5" />
              </div>
              <div class="space-y-1.5">
                <h3 class="text-sm font-bold text-slate-900 group-hover:text-[#0b409c] transition-colors">
                  {feat.title}
                </h3>
                <p class="text-xs text-slate-500 leading-relaxed">{feat.desc}</p>
              </div>
            </a>
          {/each}
        </div>
      </div>
    </section>

    <!-- 4. INTERACTIVE APP SHOWCASE + BENEFITS SPLIT -->
    <section id="tampilan" class="scroll-mt-20 bg-[#f4f7fc] border-y border-slate-200/70 py-16">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <!-- Left Interactive Showcase -->
        <div class="lg:col-span-7">
          <WelcomeAppShowcase />
        </div>

        <!-- Right Benefits -->
        <div class="lg:col-span-5 space-y-5">
          <h2 class="text-2xl sm:text-3xl font-black text-slate-900 leading-tight">
            Dibangun untuk Operasional Apotek Modern
          </h2>
          <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
            <strong>apoteku.id</strong> membantu tim fokus melayani pasien tanpa khawatir selisih stok, kesalahan kadaluarsa batch, atau gangguan jaringan internet.
          </p>

          <div class="space-y-4 pt-1">
            {#each benefitPoints as point}
              <div class="flex items-start gap-3">
                <div class="w-6 h-6 rounded-full bg-[#e0ebff] text-[#1d63d8] flex items-center justify-center shrink-0 mt-0.5">
                  <CheckCircle2 class="w-4 h-4" />
                </div>
                <div>
                  <h3 class="text-sm font-bold text-slate-900">{point.title}</h3>
                  <p class="text-xs text-slate-500 leading-relaxed mt-0.5">{point.desc}</p>
                </div>
              </div>
            {/each}
          </div>
        </div>
      </div>
    </section>

    <!-- 5. 3-CARD WORKFLOW HIGHLIGHTS (MATCHING MOCKUP 3-COLUMN CARDS) -->
    <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-4">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
        {#each roleHighlights as item}
          <div class="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs flex flex-col justify-between gap-5">
            <div class="space-y-3">
              <Quote class="w-6 h-6 text-[#e0ebff] fill-[#e0ebff]" />
              <p class="text-xs text-slate-600 leading-relaxed">
                {item.quote}
              </p>
            </div>
            <div class="flex items-center gap-3 pt-2 border-t border-slate-100">
              <div class="w-9 h-9 rounded-full {item.badgeClass} font-black text-xs flex items-center justify-center shrink-0">
                {item.initials}
              </div>
              <div class="min-w-0">
                <div class="text-xs font-bold text-slate-900 truncate">{item.roleName}</div>
                <div class="text-[11px] text-slate-400 truncate">{item.focus}</div>
              </div>
            </div>
          </div>
        {/each}
      </div>
    </section>

    <!-- 5b. PENAWARAN HARGA & PAKET LANGGANAN (TERPADU DENGAN CONSOLE BILLING) -->
    <section id="penawaran" class="scroll-mt-20 bg-[#f8faff] border-y border-slate-200/70 py-16 mt-12">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div class="text-center max-w-2xl mx-auto space-y-2">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#1d63d8]">
            PAKET BERLANGGANAN
          </div>
          <h2 class="text-2xl sm:text-3xl font-black text-slate-900">
            Pilih Paket Sesuai Skala Apotek Anda
          </h2>
          <p class="text-xs sm:text-sm text-slate-500 leading-relaxed">
            {#if trialPlan && paidPlanNames.length > 0}
              Mulai dengan {trialDays > 0 ? `uji coba gratis ${trialDays} hari` : trialPlan.name.toLowerCase()} penuh semua menu atau langsung aktifkan paket {paidPlanNames.join(", ")}.
            {:else if paidPlanNames.length > 0}
              Pilih langsung paket {paidPlanNames.join(", ")} yang sesuai dengan kebutuhan operasional apotek Anda.
            {:else}
              Pilih paket langganan yang sesuai dengan jumlah cabang dan skala operasional apotek Anda.
            {/if}
          </p>
        </div>

        <SubscriptionPricingCards
          mode="public"
          plans={publicPlans}
          isLoading={isLoadingPlans}
          errorMessage={plansError}
          onRetry={loadPublicPlans}
          isAuthenticated={Boolean(authStore.user)}
        />
      </div>
    </section>

    <!-- 6. MANUAL PENGGUNAAN BERTAHAP -->
    <WelcomeManualSection />
  </main>

  <WelcomeFooter />
</div>
{/if}
