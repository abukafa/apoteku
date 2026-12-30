<script lang="ts">
  import { BookOpen, CheckCircle2, ChevronDown, Clock, Search } from "lucide-svelte";
  import { MANUAL_CHAPTERS, type ManualCategory } from "$lib/data/manualContent";

  interface Props {
    selectedCategory?: ManualCategory;
  }

  let { selectedCategory = "SEMUA" }: Props = $props();
  let manualSearch = $state("");
  let expandedChapterId = $state<string>(MANUAL_CHAPTERS[0]?.id || "");

  let filteredChapters = $derived.by(() => {
    const q = manualSearch.trim().toLowerCase();
    return MANUAL_CHAPTERS.filter((ch) => {
      const matchCat = selectedCategory === "SEMUA" || ch.category === selectedCategory;
      if (!matchCat) return false;
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.targetRoles.toLowerCase().includes(q) ||
        ch.steps.some(
          (s) => s.title.toLowerCase().includes(q) || s.detail.toLowerCase().includes(q)
        )
      );
    });
  });

  function toggleChapter(id: string) {
    expandedChapterId = expandedChapterId === id ? "" : id;
  }
</script>

<section id="manual" class="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
  <div class="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 sm:p-8 space-y-6">
    <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
      <div>
        <div class="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1d63d8]">
          <BookOpen class="w-3.5 h-3.5" />
          <span>Pusat Panduan &amp; SOP</span>
        </div>
        <h2 class="text-xl sm:text-2xl font-black text-slate-900 mt-1">
          Manual Penggunaan Aplikasi (Dilengkapi Bertahap)
        </h2>
        <p class="text-xs text-slate-500 mt-1">
          Panduan operasional per modul &amp; peran tim apotek yang terus dilengkapi secara bertahap.
        </p>
      </div>

      <div class="relative w-full md:w-72">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          bind:value={manualSearch}
          placeholder="Cari panduan (mis. FEFO, opname, PIN)..."
          class="w-full bg-slate-50 pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:bg-white focus:border-[#1d63d8] focus:outline-none"
        />
      </div>
    </div>

    <div class="space-y-3">
      {#if filteredChapters.length === 0}
        <div class="py-10 text-center text-xs text-slate-400">
          Tidak ditemukan panduan yang cocok dengan pencarian "{manualSearch}".
        </div>
      {:else}
        {#each filteredChapters as chapter (chapter.id)}
          {@const isOpen = expandedChapterId === chapter.id}
          <div class="rounded-2xl border transition-all {isOpen ? 'border-[#1d63d8]/30 bg-[#f0f5ff]/50' : 'border-slate-200 bg-white hover:border-slate-300'}">
            <button
              type="button"
              onclick={() => toggleChapter(chapter.id)}
              class="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div class="space-y-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-bold text-slate-900">{chapter.title}</span>
                  {#if chapter.status === "tersedia"}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-[#10b981] border border-emerald-200">
                      <CheckCircle2 class="w-3 h-3" /> Tersedia
                    </span>
                  {:else}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                      <Clock class="w-3 h-3" /> Dilengkapi Bertahap
                    </span>
                  {/if}
                </div>
                <div class="text-xs text-slate-500">
                  Peran: <strong class="text-slate-700">{chapter.targetRoles}</strong> &bull;
                  Rute: <span class="font-mono text-[#1d63d8]">{chapter.relatedRoute}</span>
                </div>
              </div>
              <ChevronDown class="w-4 h-4 text-slate-400 shrink-0 transition-transform {isOpen ? 'rotate-180 text-[#1d63d8]' : ''}" />
            </button>

            {#if isOpen}
              <div class="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 space-y-3">
                <p class="text-xs text-slate-600 leading-relaxed">{chapter.summary}</p>
                {#if chapter.screenshot}
                  <div class="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                    <div class="bg-[#f4f7fc] max-h-64 overflow-hidden flex items-center justify-center p-2">
                      <img
                        src={chapter.screenshot.src}
                        alt={chapter.screenshot.alt}
                        class="max-h-56 w-auto object-contain rounded-lg"
                        onerror={(e) => {
                          const wrapper = (e.currentTarget as HTMLElement).closest(".rounded-xl");
                          if (wrapper) (wrapper as HTMLElement).style.display = "none";
                        }}
                      />
                    </div>
                    {#if chapter.screenshot.caption}
                      <div class="px-3 py-1.5 border-t border-slate-100 text-[11px] text-slate-500">
                        {chapter.screenshot.caption}
                      </div>
                    {/if}
                  </div>
                {/if}
                <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {#each chapter.steps as step, idx}
                    <div class="p-3.5 rounded-xl bg-white border border-slate-200/80 space-y-1">
                      <div class="text-[10px] font-black text-[#1d63d8] uppercase">Langkah {idx + 1}</div>
                      <div class="text-xs font-bold text-slate-900">{step.title}</div>
                      <p class="text-[11px] text-slate-600 leading-relaxed">{step.detail}</p>
                    </div>
                  {/each}
                </div>
                {#if chapter.tips}
                  <div class="p-3 rounded-xl bg-[#e0ebff]/60 border border-[#e0ebff] text-[11px] text-[#023075] font-medium">
                    <strong>Tips:</strong> {chapter.tips}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </div>
</section>
