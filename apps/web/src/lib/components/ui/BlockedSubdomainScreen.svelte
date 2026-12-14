<script lang="ts">
  import { ShieldAlert, ArrowLeft, Globe } from "lucide-svelte";

  interface Props {
    subdomain?: string | null;
    rootDomain?: string;
    rootOrigin?: string;
  }

  let {
    subdomain = null,
    rootDomain = "apoteku.id",
    rootOrigin = "https://apoteku.id"
  }: Props = $props();
</script>

<div class="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 relative overflow-hidden">
  <div class="absolute -top-32 -left-32 w-96 h-96 bg-rose-600/20 rounded-full blur-3xl pointer-events-none"></div>
  <div class="absolute -bottom-32 -right-32 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none"></div>

  <div class="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl p-7 sm:p-8 border border-slate-100 text-center space-y-5">
    <div class="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto shadow-xs">
      <ShieldAlert class="w-8 h-8" />
    </div>

    <div class="space-y-2">
      <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
        <span>Subdomain Tidak Terdaftar</span>
      </div>
      <h1 class="text-xl font-black text-slate-900 tracking-tight">
        Akses Subdomain Diblokir
      </h1>
      <p class="text-xs text-slate-600 leading-relaxed">
        {#if subdomain}
          Subdomain <span class="font-mono font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">{subdomain}.{rootDomain}</span> belum terdaftar atau sedang tidak aktif di sistem <span class="font-bold text-[#023075]">apoteku.id</span>.
        {:else}
          Subdomain yang Anda akses tidak terdaftar pada sistem <span class="font-bold text-[#023075]">apoteku.id</span>.
        {/if}
      </p>
    </div>

    <div class="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 text-[11px] text-slate-500 text-left space-y-1">
      <div class="font-bold text-slate-700 flex items-center gap-1.5">
        <Globe class="w-3.5 h-3.5 text-[#1d63d8]" />
        <span>Pastikan alamat apotek Anda benar</span>
      </div>
      <p>
        Portal apotek hanya dapat diakses melalui subdomain resmi yang terdaftar oleh administrator tenant Anda.
      </p>
    </div>

    <a
      href={rootOrigin}
      class="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-md shadow-blue-600/20 transition-all"
    >
      <ArrowLeft class="w-4 h-4" />
      <span>Kembali ke Beranda {rootDomain}</span>
    </a>
  </div>
</div>
