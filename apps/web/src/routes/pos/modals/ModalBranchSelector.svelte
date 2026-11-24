<script lang="ts">
  import { Store, X, Search, MapPin, Check } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { Branch } from "../types";

  let {
    open = $bindable(false),
    branches = [],
    selectedBranchId = "",
    selectedBranchIndex = 0,
    onSelectBranch,
    onClose
  }: {
    open?: boolean;
    branches: Branch[];
    selectedBranchId?: string;
    selectedBranchIndex?: number;
    onSelectBranch: (branchId: string) => Promise<void> | void;
    onClose: () => void;
  } = $props();

  let branchSearchQuery = $state("");
  let branchSearchInputEl: HTMLInputElement | null = $state(null);
  let highlightedIndex = $state(0);

  let filteredBranches = $derived(
    branches.filter(
      (b) =>
        b.name.toLowerCase().includes(branchSearchQuery.toLowerCase()) ||
        b.code.toLowerCase().includes(branchSearchQuery.toLowerCase()) ||
        (b.address && b.address.toLowerCase().includes(branchSearchQuery.toLowerCase()))
    )
  );

  $effect(() => {
    if (open) {
      highlightedIndex = 0;
      branchSearchQuery = "";
      setTimeout(() => {
        branchSearchInputEl?.focus();
        branchSearchInputEl?.select();
      }, 50);
    }
  });

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (filteredBranches.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        highlightedIndex = (highlightedIndex + 1) % filteredBranches.length;
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        highlightedIndex = (highlightedIndex - 1 + filteredBranches.length) % filteredBranches.length;
        return;
      }
      if (e.key === "Enter") {
        if (filteredBranches[highlightedIndex]) {
          e.preventDefault();
          e.stopPropagation();
          onSelectBranch(filteredBranches[highlightedIndex].id);
          onClose();
        }
        return;
      }
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    onkeydown={handleModalKeydown}
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] my-auto animate-fadeIn">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center border border-blue-100 shadow-2xs">
            <Store class="w-5 h-5" />
          </div>
          <div>
            <h3 id="branch-modal-title" class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Pilih Cabang Operasional Kasir</span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pilih untuk memuat stok fisik dan lokasi transaksi POS.
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={onClose}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Search Filter -->
      <div class="pt-3 pb-1 flex-shrink-0">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={branchSearchInputEl}
            type="text"
            bind:value={branchSearchQuery}
            onkeydown={handleModalKeydown}
            placeholder="Cari kode, nama cabang, atau alamat..."
            class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
          />
          {#if branchSearchQuery}
            <button
              type="button"
              onclick={() => { branchSearchQuery = ""; branchSearchInputEl?.focus(); }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>
      </div>

      <!-- Branch Cards List -->
      <div class="py-3 overflow-y-auto no-scrollbar space-y-2.5 max-h-[55vh] pr-1">
        {#if filteredBranches.length === 0}
          <div class="text-center py-8 text-xs text-slate-400">
            Tidak ada cabang yang cocok dengan pencarian "{branchSearchQuery}"
          </div>
        {:else}
          {#each filteredBranches as branch, bIdx (branch.id)}
            {@const isCurrent = branch.id === selectedBranchId}
            {@const isNavSelected = highlightedIndex === bIdx}
            <button
              type="button"
              onclick={async () => {
                await onSelectBranch(branch.id);
                onClose();
              }}
              class="w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 {isNavSelected ? 'ring-2 ring-blue-500/50 bg-blue-50 border-[#1d63d8] shadow-xs' : isCurrent ? 'bg-blue-50/70 border-[#1d63d8] ring-2 ring-blue-500/20 shadow-xs' : 'bg-white hover:bg-slate-50/90 border-slate-200 hover:border-blue-300'}"
            >
              <div class="flex items-start gap-3">
                <div class="w-9 h-9 rounded-lg flex items-center justify-center font-black text-xs flex-shrink-0 mt-0.5 {isCurrent ? 'bg-[#0c2e7a] text-white shadow-2xs' : 'bg-slate-100 text-slate-700 border border-slate-200'}">
                  {branch.code || "BR"}
                </div>
                <div class="space-y-1">
                  <div class="flex items-center gap-2">
                    <span class="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                      {branch.name}
                    </span>
                  </div>
                  {#if branch.address || branch.sia}
                    <div class="flex items-center gap-3 text-[10px] text-slate-400">
                      {#if branch.address}
                        <span class="flex items-center gap-1">
                          <MapPin class="w-2.5 h-2.5" />
                          <span class="truncate max-w-[240px]">{branch.address}</span>
                        </span>
                      {:else if branch.sia}
                        <span>SIA: {branch.sia}</span>
                      {/if}
                    </div>
                  {/if}
                </div>
              </div>

              <div class="flex-shrink-0 pt-1">
                {#if isCurrent}
                  <div class="flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px] border border-emerald-200 shadow-2xs">
                    <Check class="w-3 h-3" />
                    <span>Aktif</span>
                  </div>
                {:else}
                  <div class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-600 font-bold text-[10px] border border-slate-200 transition-all">
                    Pilih
                  </div>
                {/if}
              </div>
            </button>
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/if}
