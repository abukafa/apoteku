<script lang="ts">
  import { RotateCcw, X, Search, Trash2 } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { HeldCart } from "../types";
  import { toValidPriceTier, MODE_CONFIG } from "../utils";

  let {
    open = $bindable(false),
    heldCarts = [],
    currentTransactionId = "",
    isSupervisorOrAbove = false,
    selectedHeldIndex = 0,
    onRecall,
    onCancel,
    onClose
  }: {
    open?: boolean;
    heldCarts: HeldCart[];
    currentTransactionId?: string;
    isSupervisorOrAbove?: boolean;
    selectedHeldIndex?: number;
    onRecall: (cart: HeldCart) => void;
    onCancel: (cart: HeldCart) => void;
    onClose: () => void;
  } = $props();

  let heldSearchQuery = $state("");
  let heldSearchInputEl: HTMLInputElement | null = $state(null);
  let highlightedIndex = $state(0);

  let filteredHeldCarts = $derived(
    heldCarts.filter(
      (h) =>
        h.refNo.toLowerCase().includes(heldSearchQuery.toLowerCase()) ||
        (h.patientName || "").toLowerCase().includes(heldSearchQuery.toLowerCase()) ||
        (h.customerName || "").toLowerCase().includes(heldSearchQuery.toLowerCase())
    )
  );

  $effect(() => {
    if (open) {
      highlightedIndex = 0;
      heldSearchQuery = "";
      setTimeout(() => {
        heldSearchInputEl?.focus();
        heldSearchInputEl?.select();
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

    if (filteredHeldCarts.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        highlightedIndex = (highlightedIndex + 1) % filteredHeldCarts.length;
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        highlightedIndex = (highlightedIndex - 1 + filteredHeldCarts.length) % filteredHeldCarts.length;
        return;
      }
      if (e.key === "Enter") {
        if (filteredHeldCarts[highlightedIndex]) {
          e.preventDefault();
          e.stopPropagation();
          onRecall(filteredHeldCarts[highlightedIndex]);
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
    onclick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <RotateCcw class="w-4 h-4 text-blue-600" />
          <span>Daftar Draft Transaksi (F7)</span>
        </h3>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer transition-colors" title="Tutup (Esc)">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if heldCarts.length === 0}
        <div class="py-8 text-center text-slate-400 text-xs">
          Tidak ada draft transaksi saat ini.
        </div>
      {:else}
        <!-- Search Filter -->
        <div class="pb-1 flex-shrink-0">
          <div class="relative flex items-center">
            <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              bind:this={heldSearchInputEl}
              type="text"
              bind:value={heldSearchQuery}
              onkeydown={handleModalKeydown}
              placeholder="Cari no. draft / invoice, nama pasien, atau pelanggan..."
              class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
            />
            {#if heldSearchQuery}
              <button
                type="button"
                onclick={() => { heldSearchQuery = ""; heldSearchInputEl?.focus(); }}
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X class="w-4 h-4" />
              </button>
            {/if}
          </div>
        </div>

        {#if filteredHeldCarts.length === 0}
          <div class="py-8 text-center text-slate-400 text-xs">
            Tidak ada draft transaksi yang cocok dengan "{heldSearchQuery}".
          </div>
        {:else}
          <div class="space-y-2 max-h-80 overflow-y-auto">
            {#each filteredHeldCarts as hc, hcIdx}
              <div
                role="button"
                tabindex="0"
                onclick={() => onRecall(hc)}
                onkeydown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onRecall(hc);
                  }
                }}
                class="p-3 rounded-xl flex items-center justify-between text-xs border transition-all cursor-pointer hover:border-blue-400 hover:shadow-xs {highlightedIndex === hcIdx ? 'bg-blue-100 border-blue-400 ring-2 ring-blue-500/40 shadow-xs font-semibold' : hc.id === currentTransactionId ? 'bg-emerald-50/90 border-emerald-300 ring-2 ring-emerald-500/40 shadow-xs' : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'}"
              >
                <div>
                  <div class="flex items-center gap-2">
                    <span class="font-bold text-slate-900">{hc.refNo} &bull; {hc.patientName}</span>
                    {#if hc.id === currentTransactionId}
                      <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-600 text-white shadow-2xs">Sedang Aktif</span>
                    {/if}
                  </div>
                  <div class="text-[10px] text-slate-500">Draft disimpan: {hc.heldAt} &bull; {hc.cart.length} item obat &bull; Mode: {MODE_CONFIG[toValidPriceTier(hc.customerType)]?.name || hc.customerType}</div>
                  <div class="font-mono font-bold text-blue-700 mt-0.5">Rp {hc.total.toLocaleString("id-ID")}</div>
                </div>
                <div class="flex items-center gap-1.5">
                  {#if isSupervisorOrAbove}
                    <button
                      type="button"
                      onclick={(e) => {
                        e.stopPropagation();
                        onCancel(hc);
                      }}
                      class="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                      title="Batalkan Draft (Khusus Supervisor / Rekam Audit)"
                    >
                      <Trash2 class="w-4 h-4" />
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      {/if}

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onclick={onClose}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer transition-colors"
        >
          Tutup (Esc)
        </button>
      </div>
    </div>
  </div>
{/if}
