<script lang="ts">
  import { page } from "$app/stores";
  import { Download, Smartphone, X } from "lucide-svelte";
  import { pwaInstallStore } from "$lib/stores/pwaInstallStore.svelte";

  interface Props {
    variant?: "banner" | "login-card";
  }

  let { variant = "banner" }: Props = $props();

  let visible = $derived(pwaInstallStore.shouldShowBanner($page.url.pathname));
</script>

{#if visible}
  {#if variant === "login-card"}
    <div
      class="relative z-10 w-full max-w-md mt-4 rounded-2xl border border-teal-400/30 bg-slate-900/75 backdrop-blur-md px-4 py-3 text-white shadow-xl"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-start gap-3 min-w-0">
          <div
            class="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0 mt-0.5"
          >
            <Smartphone class="w-4 h-4 text-teal-300" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-bold text-white">Install Aplikasi Apoteku</p>
            <p class="text-[11px] text-slate-300 leading-snug mt-0.5">
              Pasang di perangkat agar login &amp; kasir POS tetap dapat diakses saat offline.
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => pwaInstallStore.dismissBanner()}
          class="text-slate-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer shrink-0"
          aria-label="Tutup ajakan install"
          title="Tutup"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
      <div class="mt-2.5 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => pwaInstallStore.dismissBanner()}
          class="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          Nanti
        </button>
        <button
          type="button"
          disabled={pwaInstallStore.isPrompting}
          onclick={() => pwaInstallStore.promptInstall()}
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
        >
          <Download class="w-3.5 h-3.5" />
          <span>{pwaInstallStore.isPrompting ? "Memasang..." : "Install Aplikasi"}</span>
        </button>
      </div>
    </div>
  {:else}
    <div
      class="bg-gradient-to-r from-teal-50 via-emerald-50 to-cyan-50 border-b border-teal-200/80 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2.5 min-w-0">
        <div
          class="w-7 h-7 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0"
        >
          <Download class="w-3.5 h-3.5" />
        </div>
        <div class="text-slate-700 font-medium min-w-0">
          <span class="font-bold text-teal-900">Install Aplikasi Apoteku:</span>
          <span class="ml-1 text-slate-600">
            Akses kasir POS lebih cepat, layar penuh, dan siap dipakai saat koneksi offline.
          </span>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={pwaInstallStore.isPrompting}
          onclick={() => pwaInstallStore.promptInstall()}
          class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-[11px] transition-colors cursor-pointer"
        >
          <Download class="w-3.5 h-3.5" />
          <span>{pwaInstallStore.isPrompting ? "Memasang..." : "Install Sekarang"}</span>
        </button>
        <button
          type="button"
          onclick={() => pwaInstallStore.dismissBanner()}
          class="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-teal-100/70 transition-colors cursor-pointer"
          aria-label="Tutup banner install PWA"
          title="Nanti saja"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  {/if}
{/if}
