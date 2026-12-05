<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import {
    User,
    AtSign,
    Lock,
    Phone,
    Building2,
    Eye,
    EyeOff,
    CheckCircle2,
    AlertCircle,
    ArrowRight,
    Sparkles,
    ShieldCheck
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { api } from "$lib/services/api";
  import { validateUsername, synthesizeUserEmail } from "@apoteku/core";
  import Select from "$lib/components/ui/Select.svelte";

  let fullName = $state("");
  let username = $state("");
  let password = $state("");
  let confirmPassword = $state("");
  let phone = $state("");
  let selectedBranchId = $state<string>("1");

  let showPassword = $state(false);
  let showConfirm = $state(false);
  let isSubmitting = $state(false);
  let errorMessage = $state("");
  let successMessage = $state("");

  let branches = $state<any[]>([]);
  let branchOptions = $derived(
    branches.map((b) => ({
      value: String(b.id),
      label: b.name,
      badge: b.code,
      badgeClass: "bg-blue-50 text-[#1d63d8] border border-blue-200 font-mono text-[10px]"
    }))
  );
  let domainInfo = $state<{ domain: string; website: string; pharmacyName: string; logoUrl?: string }>({
    domain: "hafidzfarma.com",
    website: "https://hafidzfarma.com",
    pharmacyName: "Apotek Hafidz Farma"
  });
  let authStatus = $state<{ userCount: number; isInitialized: boolean } | null>(null);

  // Live preview email resmi apotek
  let cleanUsername = $derived(username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, ""));
  let previewEmail = $derived(
    cleanUsername ? synthesizeUserEmail(cleanUsername, domainInfo.website, domainInfo.domain) : ""
  );

  let usernameValidation = $derived.by(() => {
    if (!username) return { valid: false, error: "", cleanUsername: "" };
    return validateUsername(username);
  });

  onMount(async () => {
    try {
      const [domainRes, branchRes, statusRes] = await Promise.all([
        api.auth.getDomainInfo().catch(() => null),
        api.branches.list().catch(() => null),
        api.auth.getStatus().catch(() => null)
      ]);

      if (domainRes?.success && domainRes.data) {
        domainInfo = domainRes.data;
      }
      if (branchRes?.success && Array.isArray(branchRes.data) && branchRes.data.length > 0) {
        branches = branchRes.data;
        selectedBranchId = branchRes.data[0]?.id || "1";
      }
      if (statusRes?.success && statusRes.data) {
        authStatus = statusRes.data;
      }
    } catch (e) {
      console.warn("Gagal memuat info pendaftaran:", e);
    }
  });

  async function handleRegister(e: SubmitEvent) {
    e.preventDefault();
    errorMessage = "";
    successMessage = "";

    if (!fullName.trim()) {
      errorMessage = "Nama lengkap wajib diisi";
      return;
    }

    if (!usernameValidation.valid) {
      errorMessage = usernameValidation.error || "Format username tidak valid";
      return;
    }

    if (!password || password.length < 6) {
      errorMessage = "Password minimal harus 6 karakter";
      return;
    }

    if (password !== confirmPassword) {
      errorMessage = "Konfirmasi password tidak cocok dengan password yang dimasukkan";
      return;
    }

    isSubmitting = true;

    try {
      const res = await authStore.register({
        fullName: fullName.trim(),
        username: cleanUsername,
        password: password.trim(),
        phone: phone.trim() || undefined,
        branchId: selectedBranchId !== "ALL" ? selectedBranchId : undefined
      });

      isSubmitting = false;

      if (res.success) {
        successMessage = res.message || `Akun ${previewEmail} berhasil dibuat! Mengalihkan...`;
        setTimeout(() => {
          if (authStore.user?.role === "GUEST") {
            goto("/pengaturan?tab=profil", { replaceState: true });
          } else {
            goto(authStore.getDefaultRoute(), { replaceState: true });
          }
        }, 1200);
      } else {
        errorMessage = res.error || "Pendaftaran akun gagal. Silakan coba lagi.";
      }
    } catch (err: any) {
      isSubmitting = false;
      errorMessage = err.message || "Terjadi kesalahan jaringan pada server apotek";
    }
  }
</script>

<svelte:head>
  <title>Daftar &bull; {domainInfo.pharmacyName || "Apotek Hafidz Farma"}</title>
</svelte:head>

<div class="min-h-screen bg-gradient-to-br from-[#091b42] via-[#0d2a6b] to-[#071638] flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden font-sans text-slate-800">
  <!-- Pharmacy Background Overlay -->
  <div class="absolute inset-0 z-0 opacity-15 mix-blend-luminosity pointer-events-none">
    <img
      src="/img/banner.png"
      alt="Apotek Background"
      class="w-full h-full object-cover"
    />
  </div>

  <!-- Decorative Glowing Backdrops -->
  <div class="absolute -top-32 -left-32 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl pointer-events-none"></div>
  <div class="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-500/15 rounded-full blur-3xl pointer-events-none"></div>

  <!-- Card Form Register -->
  <div class="relative z-10 w-full max-w-lg bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/40 p-6 sm:p-8 animate-in zoom-in-95 duration-300">
    <!-- Header Card -->
    <div class="mb-6 text-center">
      <div class="w-24 h-24 flex items-center justify-center mx-auto overflow-hidden">
        {#if domainInfo.logoUrl}
          <img
            src={domainInfo.logoUrl}
            alt={domainInfo.pharmacyName}
            class="w-full h-full object-cover"
            onerror={(e) => ((e.currentTarget as HTMLElement).style.display = 'none')}
          />
        {:else}
          <span>HF</span>
        {/if}
      </div>
      <div>
        <h2 class="text-xl font-bold text-slate-800">Pendaftaran Akun Baru</h2>
        <p class="text-xs text-slate-500 mt-1">
          Buat akun resmi apotek dengan domain <span class="font-semibold text-[#1d63d8]">@{domainInfo.domain}</span>
        </p>
      </div>
    </div>

    <!-- Alert First User Superadmin Info -->
    {#if authStatus && !authStatus.isInitialized}
      <div class="mb-5 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-800">
        <ShieldCheck class="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div>
          <strong class="font-semibold block text-amber-900">Inisialisasi Sistem Pertama</strong>
          Sistem belum memiliki pengguna. Pengguna pertama yang terdaftar akan otomatis ditetapkan sebagai <strong>SUPER ADMIN</strong> (Level Teratas).
        </div>
      </div>
    {/if}

    <!-- Alert Error / Success -->
    {#if errorMessage}
      <div class="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2.5 text-xs text-rose-700 animate-in fade-in duration-200">
        <AlertCircle class="w-4 h-4 flex-shrink-0" />
        <span>{errorMessage}</span>
      </div>
    {/if}

    {#if successMessage}
      <div class="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-700 animate-in fade-in duration-200">
        <CheckCircle2 class="w-4 h-4 flex-shrink-0" />
        <span>{successMessage}</span>
      </div>
    {/if}

    <form onsubmit={handleRegister} class="space-y-4">
      <!-- Nama Lengkap -->
      <div>
        <label for="reg-fullname" class="block text-xs font-semibold text-slate-700 mb-1.5">
          Nama Lengkap <span class="text-rose-500">*</span>
        </label>
        <div class="relative">
          <User class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="reg-fullname"
            type="text"
            bind:value={fullName}
            placeholder="Contoh: Ahmad Abu Kafa, S.Farm"
            required
            class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
          />
        </div>
      </div>

      <!-- Username & Live Email Preview -->
      <div>
        <label for="reg-username" class="block text-xs font-semibold text-slate-700 mb-1.5">
          Username Akun <span class="text-rose-500">*</span>
        </label>
        <div class="relative">
          <AtSign class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="reg-username"
            type="text"
            bind:value={username}
            placeholder="abukafa (huruf kecil & angka)"
            required
            class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
          />
        </div>

        <!-- Live Preview Email Badge -->
        {#if previewEmail}
          <div class="mt-2 p-2.5 bg-blue-50/80 border border-blue-200/70 rounded-xl flex items-center justify-between text-xs">
            <span class="text-slate-500 text-[11px]">Email Resmi Anda:</span>
            <span class="font-bold text-[#1d63d8] font-mono tracking-tight">{previewEmail}</span>
          </div>
        {:else}
          <p class="text-[11px] text-slate-400 mt-1">
            Gunakan huruf kecil, angka, atau titik. Email resmi akan otomatis digenerate.
          </p>
        {/if}
      </div>

      <!-- Password & Konfirmasi Grid -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label for="reg-password" class="block text-xs font-semibold text-slate-700 mb-1.5">
            Password <span class="text-rose-500">*</span>
          </label>
          <div class="relative">
            <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-password"
              type={showPassword ? "text" : "password"}
              bind:value={password}
              placeholder="Minimal 6 karakter"
              required
              class="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
            />
            <button
              type="button"
              onclick={() => (showPassword = !showPassword)}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
            >
              {#if showPassword}
                <EyeOff class="w-3.5 h-3.5" />
              {:else}
                <Eye class="w-3.5 h-3.5" />
              {/if}
            </button>
          </div>
        </div>

        <div>
          <label for="reg-confirm" class="block text-xs font-semibold text-slate-700 mb-1.5">
            Konfirmasi Password <span class="text-rose-500">*</span>
          </label>
          <div class="relative">
            <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-confirm"
              type={showConfirm ? "text" : "password"}
              bind:value={confirmPassword}
              placeholder="Ulangi password"
              required
              class="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
            />
            <button
              type="button"
              onclick={() => (showConfirm = !showConfirm)}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
            >
              {#if showConfirm}
                <EyeOff class="w-3.5 h-3.5" />
              {:else}
                <Eye class="w-3.5 h-3.5" />
              {/if}
            </button>
          </div>
        </div>
      </div>

      <!-- Cabang Penugasan & No. WhatsApp Grid -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {#if branches.length > 0}
          <div>
            <label for="reg-branch" class="block text-xs font-semibold text-slate-700 mb-1.5">
              Cabang Penugasan <span class="text-rose-500">*</span>
            </label>
            <Select
              id="reg-branch"
              bind:value={selectedBranchId}
              options={branchOptions}
              icon={Building2}
              placeholder="Pilih cabang penugasan..."
            />
            <span class="text-[10px] text-slate-400 mt-1 block">Lokasi apotek tempat bertugas</span>
          </div>
        {/if}

        <div class={branches.length === 0 ? "sm:col-span-2" : ""}>
          <label for="reg-phone" class="block text-xs font-semibold text-slate-700 mb-1.5">
            Nomor WhatsApp <span class="text-[10px] text-slate-400 font-normal">(Opsional)</span>
          </label>
          <div class="relative">
            <Phone class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-phone"
              type="tel"
              bind:value={phone}
              placeholder="081234567890"
              class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
            />
          </div>
          <span class="text-[10px] text-slate-400 mt-1 block">Untuk koordinasi operasional tim apotek</span>
        </div>
      </div>

      <!-- Tombol Submit -->
      <div class="pt-2">
        <button
          type="submit"
          disabled={isSubmitting}
          class="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#1d63d8] hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-blue-600/25 cursor-pointer"
        >
          {#if isSubmitting}
            <span class="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
            <span>Mendaftarkan Akun...</span>
          {:else}
            <span>Daftar Akun Pegawai</span>
            <ArrowRight class="w-4 h-4" />
          {/if}
        </button>
      </div>
    </form>

    <!-- Footer Back to Login -->
    <div class="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
      Sudah memiliki akun apotek?
      <a href="/login" class="font-bold text-[#1d63d8] hover:text-blue-800 ml-1 transition-colors">
        Masuk di sini
      </a>
    </div>
  </div>

  <!-- Bottom Copyright -->
  <div class="relative z-10 mt-6 text-center text-xs text-white/70">
    <div>&copy; 2026 {domainInfo.pharmacyName} &bull; Powered by <a href="http://semangkamedia.github.io" target="_blank" class="text-blue-400 hover:underline">Semangkamedia</a></div>
  </div>
</div>
