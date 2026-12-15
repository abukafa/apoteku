<script lang="ts">
  import {
    BookOpen,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    Image as ImageIcon,
    Info,
    Search,
    Users
  } from "lucide-svelte";
  import { canAccessRoute } from "@apoteku/core";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Modal from "$lib/components/ui/Modal.svelte";
  import { authStore, toCoreRole } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import {
    MANUAL_CHAPTERS,
    type ManualCategory,
    type ManualScreenshot
  } from "$lib/data/manualContent";
  import ManualScreenshotBox from "./components/ManualScreenshotBox.svelte";
  import {
    MANUAL_CATEGORY_OPTIONS,
    filterManualChapters,
    getChapterNeighbors
  } from "./utils";

  const ALL_CHAPTER_IDS = MANUAL_CHAPTERS.map((c) => c.id);
  const DEFAULT_CHAPTER_ID = ALL_CHAPTER_IDS[0] ?? "getting-started";

  let selectedCategory = $state<ManualCategory>("SEMUA");
  let searchQuery = $state("");
  let activeChapterId = $state<string>(DEFAULT_CHAPTER_ID);
  let zoomScreenshot = $state<ManualScreenshot | null>(null);

  bindUrlTab<string>({
    allowedTabs: ALL_CHAPTER_IDS,
    defaultTab: DEFAULT_CHAPTER_ID,
    getTab: () => activeChapterId,
    setTab: (id) => {
      activeChapterId = id;
    }
  });

  let filteredChapters = $derived(
    filterManualChapters(MANUAL_CHAPTERS, selectedCategory, searchQuery)
  );

  let activeChapter = $derived.by(() => {
    const inFiltered = filteredChapters.find((c) => c.id === activeChapterId);
    if (inFiltered) return inFiltered;
    return filteredChapters[0] ?? MANUAL_CHAPTERS.find((c) => c.id === activeChapterId) ?? MANUAL_CHAPTERS[0];
  });

  let neighbors = $derived(
    getChapterNeighbors(filteredChapters, activeChapter?.id ?? "")
  );

  let canOpenRelatedRoute = $derived.by(() => {
    if (!activeChapter?.relatedRoute || !authStore.user) return false;
    return canAccessRoute(
      toCoreRole(authStore.user.role),
      activeChapter.relatedRoute,
      authStore.activeCustomPermissions
    ).allowed;
  });

  function selectChapter(id: string) {
    activeChapterId = id;
  }
</script>

<svelte:head>
  <title>User Manual &bull; {tenantStore.current.name || "Apoteku"}</title>
</svelte:head>

<div class="space-y-6">
  <PageHeader
    title="User Manual & SOP Internal"
    subtitle="Panduan operasional tim apotek dari satu sumber data terpusat dengan halaman utama"
    icon={BookOpen}
    breadcrumbs={[{ label: "User Manual" }]}
  />

  <!-- FILTER KATEGORI & PENCARIAN -->
  <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
    <div class="flex flex-wrap items-center gap-1.5">
      {#each MANUAL_CATEGORY_OPTIONS as cat}
        <button
          type="button"
          onclick={() => (selectedCategory = cat.value)}
          class="px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer {selectedCategory === cat.value
            ? 'bg-brand-blue-700 text-white shadow-xs'
            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'}"
        >
          {cat.label}
        </button>
      {/each}
    </div>

    <div class="relative w-full lg:w-80">
      <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        type="text"
        bind:value={searchQuery}
        placeholder="Cari bab, peran, fitur, atau shortcut..."
        class="w-full bg-slate-50 pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:bg-white focus:border-brand-blue-600 focus:outline-none"
      />
    </div>
  </div>

  <!-- LAYOUT DOKUMENTASI 2-KOLOM -->
  {#if filteredChapters.length === 0}
    <div class="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
      <div class="text-sm font-bold text-slate-700">Panduan tidak ditemukan</div>
      <p class="text-xs text-slate-500">
        Tidak ada bab yang cocok dengan filter "{searchQuery || selectedCategory}".
      </p>
      <button
        type="button"
        onclick={() => {
          selectedCategory = "SEMUA";
          searchQuery = "";
        }}
        class="mt-2 inline-flex items-center px-3.5 py-1.5 rounded-xl bg-brand-blue-50 text-brand-blue-700 text-xs font-bold hover:bg-brand-blue-100 cursor-pointer"
      >
        Reset Filter
      </button>
    </div>
  {:else if activeChapter}
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <!-- KOLOM KIRI: DAFTAR BAB -->
      <aside class="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3 space-y-1.5 lg:sticky lg:top-20">
        <div class="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Daftar Bab ({filteredChapters.length})
        </div>
        {#each filteredChapters as chapter (chapter.id)}
          {@const isActive = activeChapter.id === chapter.id}
          <button
            type="button"
            onclick={() => selectChapter(chapter.id)}
            class="w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 {isActive
              ? 'border-brand-blue-600/40 bg-brand-blue-50/70 shadow-2xs'
              : 'border-transparent hover:bg-slate-50 hover:border-slate-200'}"
          >
            <div class="flex items-start justify-between gap-2">
              <span class="text-xs font-bold leading-snug {isActive ? 'text-brand-blue-800' : 'text-slate-800'}">
                {chapter.title}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <Badge
                type={chapter.status === "tersedia" ? "SUCCESS" : "WARNING"}
                label={chapter.status === "tersedia" ? "Tersedia" : "Bertahap"}
                size="sm"
              />
              <span class="text-[10px] font-semibold text-slate-500">{chapter.category}</span>
            </div>
          </button>
        {/each}
      </aside>

      <!-- KOLOM KANAN: DETAIL PANDUAN -->
      <main class="lg:col-span-8 xl:col-span-9 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-7 space-y-6">
        <div class="border-b border-slate-100 pb-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <Badge type="INFO" label={activeChapter.category} size="sm" />
              <Badge
                type={activeChapter.status === "tersedia" ? "SUCCESS" : "WARNING"}
                label={activeChapter.status === "tersedia" ? "Panduan Lengkap Tersedia" : "Dilengkapi Bertahap"}
                size="sm"
              />
            </div>
            <h2 class="text-lg sm:text-xl font-black text-slate-900 leading-snug">
              {activeChapter.title}
            </h2>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span class="inline-flex items-center gap-1.5">
                <Users class="w-3.5 h-3.5 text-slate-400" />
                <span>Peran: <strong class="text-slate-700">{activeChapter.targetRoles}</strong></span>
              </span>
              <span class="font-mono text-[11px] text-brand-blue-700 bg-brand-blue-50 px-2 py-0.5 rounded-md">
                {activeChapter.relatedRoute}
              </span>
            </div>
          </div>

          {#if canOpenRelatedRoute}
            <a
              href={activeChapter.relatedRoute}
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white text-xs font-bold shadow-xs shrink-0 transition-colors"
            >
              <span>Buka Modul</span>
              <ExternalLink class="w-3.5 h-3.5" />
            </a>
          {:else}
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-[11px] font-semibold shrink-0">
              Sesuai Izin Peran
            </span>
          {/if}
        </div>

        <p class="text-sm text-slate-700 leading-relaxed">
          {activeChapter.summary}
        </p>

        <!-- SCREENSHOT UTAMA MENU -->
        <div class="space-y-2">
          <div class="text-xs font-bold text-slate-700">Tampilan Layar Menu</div>
          <ManualScreenshotBox
            screenshot={activeChapter.screenshot}
            fallbackLabel="Screenshot Menu Belum Ditambahkan"
            expectedPath={`apps/web/static/img/manual/${activeChapter.id}.png`}
            onZoom={(shot) => (zoomScreenshot = shot)}
          />
        </div>

        <!-- LANGKAH-LANGKAH OPERASIONAL -->
        <div class="space-y-3">
          <div class="flex items-center gap-2 text-xs font-bold text-slate-800">
            <CheckCircle2 class="w-4 h-4 text-emerald-600" />
            <span>Langkah Penggunaan ({activeChapter.steps.length} Tahap)</span>
          </div>
          <div class="space-y-3">
            {#each activeChapter.steps as step, idx}
              <div class="p-4 rounded-2xl border border-slate-200/85 bg-slate-50/50 space-y-3">
                <div class="flex items-start gap-3">
                  <span class="w-6 h-6 rounded-lg bg-brand-blue-700 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <div class="space-y-1 min-w-0">
                    <h3 class="text-sm font-bold text-slate-900">{step.title}</h3>
                    <p class="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
                  </div>
                </div>
                {#if step.screenshot}
                  <div class="pl-9">
                    <ManualScreenshotBox
                      screenshot={step.screenshot}
                      compact={true}
                      onZoom={(shot) => (zoomScreenshot = shot)}
                    />
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </div>

        {#if activeChapter.tips}
          <div class="p-4 rounded-2xl bg-sky-50 border border-sky-200/80 flex items-start gap-3 text-xs text-sky-950">
            <Info class="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <div class="leading-relaxed">
              <strong>Tips Operasional:</strong> {activeChapter.tips}
            </div>
          </div>
        {/if}

        <!-- NAVIGASI BAB SEBELUMNYA / SELANJUTNYA -->
        <div class="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          {#if neighbors.prev}
            <button
              type="button"
              onclick={() => selectChapter(neighbors.prev!.id)}
              class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer max-w-[48%] text-left"
            >
              <ChevronLeft class="w-4 h-4 shrink-0 text-slate-400" />
              <span class="truncate">{neighbors.prev.title}</span>
            </button>
          {:else}
            <div></div>
          {/if}

          {#if neighbors.next}
            <button
              type="button"
              onclick={() => selectChapter(neighbors.next!.id)}
              class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-brand-blue-700 cursor-pointer max-w-[48%] text-right"
            >
              <span class="truncate">{neighbors.next.title}</span>
              <ChevronRight class="w-4 h-4 shrink-0 text-brand-blue-600" />
            </button>
          {/if}
        </div>
      </main>
    </div>
  {/if}
</div>

<!-- MODAL LIGHTBOX ZOOM SCREENSHOT -->
<Modal
  isOpen={Boolean(zoomScreenshot)}
  onClose={() => (zoomScreenshot = null)}
  title={zoomScreenshot?.alt || "Pratinjau Screenshot"}
  icon={ImageIcon}
  maxWidth="2xl"
>
  {#if zoomScreenshot}
    <div class="space-y-3">
      <div class="bg-[#f4f7fc] rounded-xl border border-slate-200 p-2 flex items-center justify-center max-h-[70vh] overflow-auto">
        <img
          src={zoomScreenshot.src}
          alt={zoomScreenshot.alt}
          class="max-w-full max-h-[65vh] object-contain rounded-lg"
        />
      </div>
      {#if zoomScreenshot.caption}
        <p class="text-xs text-slate-600 leading-relaxed">{zoomScreenshot.caption}</p>
      {/if}
    </div>
  {/if}
</Modal>
