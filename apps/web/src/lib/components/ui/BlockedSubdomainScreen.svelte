<script lang="ts">
  import { ShieldAlert, ArrowLeft, Globe, ServerCrash, RefreshCw } from "lucide-svelte";

  interface Props {
    subdomain?: string | null;
    rootDomain?: string;
    rootOrigin?: string;
    variant?: "blocked" | "unreachable";
    errorDetail?: string;
    onRetry?: () => void;
  }

  let {
    subdomain = null,
    rootDomain = "apoteku.id",
    rootOrigin = "https://apoteku.id",
    variant = "blocked",
    errorDetail = "",
    onRetry
  }: Props = $props();
</script>

<div class="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-3.5 sm:p-6 relative overflow-hidden">
  <div class="absolute -top-32 -left-32 w-72 sm:w-96 h-72 sm:h-96 {variant === 'unreachable' ? 'bg-amber-600/20' : 'bg-rose-600/20'} rounded-full blur-3xl pointer-events-none"></div>
  <div class="absolute -bottom-32 -right-32 w-72 sm:w-96 h-72 sm:h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none"></div>

  <div class="relative z-10 w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl p-5 sm:p-8 border border-slate-100 text-center space-y-4 sm:space-y-5">
    <div class="w-12 h-12 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl {variant === 'unreachable' ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-rose-50 border-rose-200 text-rose-600'} border flex items-center justify-center mx-auto shadow-xs">
      {#if variant === "unreachable"}
        <ServerCrash class="w-6 h-6 sm:w-8 sm:h-8" />
      {:else}
        <ShieldAlert class="w-6 h-6 sm:w-8 sm:h-8" />
      {/if}
    </div>

    <div class="space-y-1.5 sm:space-y-2">
      <div class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full {variant === 'unreachable' ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-rose-50 border-rose-200 text-rose-700'} border text-[10px] sm:text-[11px] font-bold">
        <span>{variant === "unreachable" ? "Backend Terputus" : "Subdomain Tidak Terdaftar"}</span>
      </div>
      <h1 class="text-lg sm:text-xl font-black text-slate-900 tracking-tight leading-snug">
        {variant === "unreachable" ? "Server Backend Belum Terjangkau" : "Akses Subdomain Diblokir"}
      </h1>
      <p class="text-[11px] sm:text-xs text-slate-600 leading-relaxed break-words">
        {#if variant === "unreachable"}
          Tidak dapat memverifikasi portal <span class="font-mono font-bold text-slate-800 break-all">{subdomain ? `${subdomain}.${rootDomain}` : rootDomain}</span> karena server backend sedang tidak aktif atau koneksi terputus.
          {#if errorDetail}
            <span class="block mt-1.5 text-[10px] sm:text-[11px] font-mono text-amber-800 bg-amber-50 px-2 py-1 rounded break-words">{errorDetail}</span>
          {/if}
        {:else if subdomain}
          Subdomain <span class="font-mono font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded break-all">{subdomain}.{rootDomain}</span> belum terdaftar atau sedang tidak aktif di sistem <span class="font-bold text-[#023075]">apoteku.id</span>.
        {:else}
          Subdomain yang Anda akses tidak terdaftar pada sistem <span class="font-bold text-[#023075]">apoteku.id</span>.
        {/if}
      </p>
    </div>

    <div class="bg-slate-50 border border-slate-200/80 rounded-xl sm:rounded-2xl p-3 sm:p-3.5 text-[11px] text-slate-500 text-left space-y-1">
      <div class="font-bold text-slate-700 flex items-center gap-1.5">
        <Globe class="w-3.5 h-3.5 text-[#1d63d8] shrink-0" />
        <span>{variant === "unreachable" ? "Cara Mengatasi" : "Pastikan alamat apotek benar"}</span>
      </div>
      <p>
        {#if variant === "unreachable"}
          Pastikan server backend sudah menyala, lalu muat ulang halaman ini.
        {:else}
          Portal apotek hanya dapat diakses melalui subdomain resmi yang terdaftar oleh administrator tenant Anda.
        {/if}
      </p>
    </div>

    <div class="flex flex-col gap-2">
      {#if variant === "unreachable" && onRetry}
        <button
          type="button"
          onclick={onRetry}
          class="w-full inline-flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
        >
          <RefreshCw class="w-4 h-4" />
          <span class="sm:hidden">Muat Ulang</span>
          <span class="hidden sm:inline">Coba Muat Ulang</span>
        </button>
      {/if}

      <a
        href={rootOrigin}
        class="w-full inline-flex items-center justify-center gap-2 py-2.5 sm:py-3 px-4 rounded-xl {variant === 'unreachable' && onRetry ? 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700' : 'bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white shadow-md shadow-blue-600/20'} text-xs font-bold transition-all"
      >
        <ArrowLeft class="w-4 h-4" />
        <span class="sm:hidden">Beranda</span>
        <span class="hidden sm:inline">Kembali ke Beranda {rootDomain}</span>
      </a>
    </div>
  </div>
</div>
