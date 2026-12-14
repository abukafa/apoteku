<script lang="ts">
  type ShowcaseKey = "dashboard" | "pos" | "stok" | "opname";

  interface ShowcaseScreen {
    id: ShowcaseKey;
    label: string;
    route: string;
    image: string;
    alt: string;
  }

  let activeScreen = $state<ShowcaseKey>("dashboard");

  const screens: ShowcaseScreen[] = [
    {
      id: "dashboard",
      label: "Dashboard",
      route: "/store",
      image: "/img/mockup/ui-dashboard.png",
      alt: "Tampilan Dashboard Store apoteku.id"
    },
    {
      id: "pos",
      label: "Kasir POS",
      route: "/store/pos",
      image: "/img/mockup/ui-kasir.png",
      alt: "Tampilan Terminal Kasir POS apoteku.id"
    },
    {
      id: "stok",
      label: "Stok FEFO",
      route: "/store/stok",
      image: "/img/mockup/ui-stok.png",
      alt: "Tampilan Manajemen Stok & FEFO apoteku.id"
    },
    {
      id: "opname",
      label: "Opname HP",
      route: "/store/stok/opname",
      image: "/img/mockup/ui-opname.png",
      alt: "Tampilan Stok Opname QR Mobile apoteku.id"
    }
  ];

  let currentScreen = $derived(
    screens.find((s) => s.id === activeScreen) ?? screens[0]
  );
</script>

<div class="relative p-3 sm:p-5 select-none">
  <!-- Signature Rounded Accent Card Backdrop (Matching Section 4 of Mockup in Apoteku Palette) -->
  <div class="absolute left-0 top-6 bottom-6 w-[45%] rounded-3xl bg-gradient-to-br from-[#023075] to-[#1d63d8] -z-10 shadow-lg"></div>
  <div class="absolute right-4 bottom-0 w-40 h-24 rounded-2xl bg-[#e0ebff] -z-10"></div>

  <div class="bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden">
    <!-- App Window Top Bar + Screen Switcher -->
    <div class="bg-[#f8fafc] border-b border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <span class="w-2.5 h-2.5 rounded-full bg-[#df1c2d]/80"></span>
        <span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
        <span class="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span>
        <span class="ml-2 text-[10px] font-mono font-bold text-slate-400">
          apoteku.id{currentScreen.route}
        </span>
      </div>

      <div class="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
        {#each screens as sc}
          <button
            type="button"
            onclick={() => (activeScreen = sc.id)}
            class="px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer {activeScreen === sc.id
              ? 'bg-white text-[#0b409c] shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'}"
          >
            {sc.label}
          </button>
        {/each}
      </div>
    </div>

    <!-- Dynamic App Screenshot Preview Canvas -->
    <div class="bg-[#f4f7fc] aspect-[3/2] w-full overflow-hidden flex items-center justify-center">
      <img
        src={currentScreen.image}
        alt={currentScreen.alt}
        class="w-full h-full object-contain"
      />
    </div>
  </div>
</div>
