<script lang="ts">
  import { Image as ImageIcon, Maximize2 } from "lucide-svelte";
  import type { ManualScreenshot } from "$lib/data/manualContent";

  interface Props {
    screenshot?: ManualScreenshot;
    fallbackLabel?: string;
    expectedPath?: string;
    compact?: boolean;
    onZoom?: (shot: ManualScreenshot) => void;
  }

  let {
    screenshot,
    fallbackLabel = "Screenshot Menu Belum Tersedia",
    expectedPath,
    compact = false,
    onZoom
  }: Props = $props();

  let hasImageError = $state(false);

  $effect(() => {
    screenshot?.src;
    hasImageError = false;
  });
</script>

{#if screenshot && !hasImageError}
  <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs group">
    <button
      type="button"
      onclick={() => onZoom?.(screenshot)}
      class="relative w-full bg-[#f4f7fc] {compact ? 'max-h-44 p-2' : 'max-h-80 p-3'} flex items-center justify-center overflow-hidden cursor-zoom-in"
      title="Klik untuk memperbesar tampilan screenshot"
    >
      <img
        src={screenshot.src}
        alt={screenshot.alt}
        class="{compact ? 'max-h-40' : 'max-h-72'} w-auto object-contain rounded-lg transition-transform duration-200 group-hover:scale-[1.01]"
        onerror={() => {
          hasImageError = true;
        }}
      />
      {#if onZoom}
        <span class="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-[10px] font-bold opacity-85 group-hover:opacity-100 transition-opacity backdrop-blur-xs">
          <Maximize2 class="w-3 h-3" />
          <span>Perbesar</span>
        </span>
      {/if}
    </button>
    {#if screenshot.caption}
      <div class="px-3.5 py-2 border-t border-slate-100 bg-slate-50/70 text-[11px] text-slate-600 leading-relaxed">
        {screenshot.caption}
      </div>
    {/if}
  </div>
{:else if !compact}
  <div class="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-6 text-center space-y-1.5">
    <div class="w-9 h-9 mx-auto rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center">
      <ImageIcon class="w-4 h-4" />
    </div>
    <div class="text-xs font-bold text-slate-700">{fallbackLabel}</div>
    {#if expectedPath}
      <p class="text-[11px] text-slate-500">
        Siapkan gambar menu ini di <code class="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-brand-blue-700">{expectedPath}</code> lalu daftarkan di <code class="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">manualContent.ts</code>.
      </p>
    {/if}
  </div>
{/if}
