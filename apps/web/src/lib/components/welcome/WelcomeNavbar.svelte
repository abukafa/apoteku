<script lang="ts">
  import { ArrowRight, LogIn, Store } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";

  let workspaceHref = $derived(authStore.user ? authStore.getDefaultRoute() : "/login");
</script>

<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
    <!-- BRAND LOGO + apoteku.id -->
    <a href="/" class="flex items-center gap-1.5 shrink-0 group">
      <img
        src="/img/apoteku-logo.png"
        alt="Logo apoteku.id"
        class="w-10 h-10 object-contain drop-shadow-xs group-hover:scale-105 transition-transform"
      />
      <span class="text-2xl font-black tracking-tight leading-none">
        <span class="text-[#023075]">apoteku</span><span class="text-[#10b981]">.id</span>
      </span>
    </a>

    <!-- CENTER NAVIGATION -->
    <nav class="hidden md:flex items-center gap-7 text-xs font-semibold text-slate-600">
      <a href="#home" class="hover:text-[#0b409c] transition-colors">Home</a>
      <a href="#fitur" class="hover:text-[#0b409c] transition-colors">Fitur</a>
      <a href="#tampilan" class="hover:text-[#0b409c] transition-colors">Tampilan</a>
      <a href="#manual" class="hover:text-[#0b409c] transition-colors">Manual</a>
      <a href="#penawaran" class="hover:text-[#0b409c] transition-colors">Penawaran</a>
    </nav>

    <!-- RIGHT ACTIONS -->
    <div class="flex items-center gap-2.5 shrink-0">
      {#if authStore.user}
        <div class="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#f0f5ff] border border-[#e0ebff] text-[11px]">
          <span class="w-2 h-2 rounded-full bg-[#10b981]"></span>
          <span class="font-bold text-[#023075] max-w-[130px] truncate">{authStore.user.fullName}</span>
        </div>
        <a
          href={workspaceHref}
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition-all"
        >
          <Store class="w-3.5 h-3.5" />
          <span>Buka Store</span>
          <ArrowRight class="w-3.5 h-3.5" />
        </a>
      {:else}
        <a
          href="#manual"
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:text-[#0b409c] hover:bg-slate-50 transition-colors"
        >
          <span>Panduan</span>
        </a>
        <a
          href="/login"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0b409c] to-[#1d63d8] hover:opacity-95 text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition-all"
        >
          <LogIn class="w-3.5 h-3.5" />
          <span>Masuk Sistem</span>
        </a>
      {/if}
    </div>
  </div>
</header>
