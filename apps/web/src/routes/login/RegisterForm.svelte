<script lang="ts">
  import { goto } from "$app/navigation";
  import {
    User,
    Lock,
    ArrowRight,
    ShieldCheck,
    Eye,
    EyeOff,
    AtSign,
    Phone,
    Building2
  } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { validateUsername, synthesizeUserEmail } from "@apoteku/core";
  import Select from "$lib/components/ui/Select.svelte";

  interface Props {
    domainInfo: {
      subdomain?: string | null;
      domain: string;
      website: string;
      pharmacyName: string;
      logoUrl?: string;
    };
    branches: any[];
    authStatus: { userCount: number; isInitialized: boolean } | null;
    errorMessage?: string;
    successMessage?: string;
  }

  let {
    domainInfo,
    branches = [],
    authStatus = null,
    errorMessage = $bindable(""),
    successMessage = $bindable("")
  }: Props = $props();

  let fullName = $state("");
  let username = $state("");
  let regPassword = $state("");
  let confirmPassword = $state("");
  let phone = $state("");
  let selectedBranchId = $state<string>("");
  let showRegPassword = $state(false);
  let showRegConfirm = $state(false);
  let isSubmitting = $state(false);

  $effect(() => {
    if (branches.length > 0) {
      const stillValid = branches.some((b) => String(b.id) === selectedBranchId);
      if (!selectedBranchId || !stillValid) {
        selectedBranchId = String(branches[0].id);
      }
    } else {
      selectedBranchId = "";
    }
  });

  let branchOptions = $derived(
    branches.map((b) => ({
      value: String(b.id),
      label: b.name,
      badge: b.code,
      badgeClass: "bg-blue-50 text-[#1d63d8] border border-blue-200 font-mono text-[10px]"
    }))
  );

  let cleanUsername = $derived(username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, ""));
  let previewEmail = $derived(
    cleanUsername ? synthesizeUserEmail(cleanUsername, domainInfo.website, domainInfo.domain) : ""
  );
  let usernameValidation = $derived.by(() => {
    if (!username) return { valid: false, error: "", cleanUsername: "" };
    return validateUsername(username);
  });

  async function handleRegister(e: SubmitEvent) {
    e.preventDefault();
    if (isSubmitting) return;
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
    if (!regPassword || regPassword.length < 6) {
      errorMessage = "Password minimal harus 6 karakter";
      return;
    }
    if (regPassword !== confirmPassword) {
      errorMessage = "Konfirmasi password tidak cocok dengan password yang dimasukkan";
      return;
    }

    isSubmitting = true;
    try {
      const resolvedBranchId =
        branches.length > 0 && selectedBranchId && selectedBranchId !== "ALL"
          ? selectedBranchId
          : undefined;
      const res = await authStore.register({
        fullName: fullName.trim(),
        username: cleanUsername,
        password: regPassword.trim(),
        phone: phone.trim() || undefined,
        branchId: resolvedBranchId
      });

      if (res.success) {
        successMessage = res.message || `Akun ${previewEmail} berhasil dibuat! Mengalihkan...`;
        setTimeout(() => {
          goto(authStore.getDefaultRoute(), { replaceState: true });
        }, 1000);
      } else {
        isSubmitting = false;
        errorMessage = res.error || "Pendaftaran akun gagal. Silakan coba lagi.";
      }
    } catch (err: any) {
      isSubmitting = false;
      errorMessage = err.message || "Terjadi kesalahan jaringan pada server apotek";
    }
  }
</script>

{#if authStatus && !authStatus.isInitialized}
  <div class="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-800">
    <ShieldCheck class="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
    <div>
      <strong class="font-semibold block text-amber-900">Inisialisasi Sistem Pertama</strong>
      Sistem belum memiliki pengguna. Pengguna pertama yang terdaftar akan otomatis ditetapkan sebagai <strong>SUPER ADMIN</strong> (Level Teratas).
    </div>
  </div>
{/if}

<form onsubmit={handleRegister} class="space-y-4">
  {#if domainInfo.subdomain}
    <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-[11px]">
      <span class="text-slate-500">Tenant Subdomain Aktif:</span>
      <span class="font-bold text-[#0c2e7a]">{domainInfo.pharmacyName} ({domainInfo.subdomain})</span>
    </div>
  {/if}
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
        placeholder="abukafa (huruf kecil tanpa spasi)"
        required
        class="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
      />
    </div>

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

  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
    <div>
      <label for="reg-password" class="block text-xs font-semibold text-slate-700 mb-1.5">
        Password <span class="text-rose-500">*</span>
      </label>
      <div class="relative">
        <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="reg-password"
          type={showRegPassword ? "text" : "password"}
          bind:value={regPassword}
          placeholder="Minimal 6 karakter"
          required
          class="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
        />
        <button
          type="button"
          onclick={() => (showRegPassword = !showRegPassword)}
          class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
        >
          {#if showRegPassword}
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
          type={showRegConfirm ? "text" : "password"}
          bind:value={confirmPassword}
          placeholder="Ulangi password"
          required
          class="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d63d8]/20 focus:border-[#1d63d8] transition-all"
        />
        <button
          type="button"
          onclick={() => (showRegConfirm = !showRegConfirm)}
          class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
        >
          {#if showRegConfirm}
            <EyeOff class="w-3.5 h-3.5" />
          {:else}
            <Eye class="w-3.5 h-3.5" />
          {/if}
        </button>
      </div>
    </div>
  </div>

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
          placeholder="Pilih cabang..."
        />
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
    </div>
  </div>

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
</form>
