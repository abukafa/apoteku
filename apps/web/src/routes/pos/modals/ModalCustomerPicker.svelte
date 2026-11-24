<script lang="ts">
  import { User, X, Search } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { Customer } from "../types";

  let {
    open = $bindable(false),
    customers = [],
    selectedCustomerId = null,
    selectedCustomerIndex = 0,
    onSelect,
    onClose
  }: {
    open?: boolean;
    customers: Customer[];
    selectedCustomerId?: string | null;
    selectedCustomerIndex?: number;
    onSelect: (customer: Customer) => void;
    onClose: () => void;
  } = $props();

  let customerSearchQuery = $state("");
  let customerSearchInputEl: HTMLInputElement | null = $state(null);
  let highlightedIndex = $state(0);

  let filteredCustomers = $derived(
    customers.filter(
      (c) =>
        c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
        c.code.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
        (c.phone && c.phone.includes(customerSearchQuery)) ||
        (c.address && c.address.toLowerCase().includes(customerSearchQuery.toLowerCase()))
    )
  );

  $effect(() => {
    if (open) {
      customerSearchQuery = "";
      highlightedIndex = 0;
      setTimeout(() => {
        customerSearchInputEl?.focus();
        customerSearchInputEl?.select();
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

    if (e.key === "ArrowDown") {
      if (filteredCustomers.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        highlightedIndex = (highlightedIndex + 1) % filteredCustomers.length;
      }
      return;
    }

    if (e.key === "ArrowUp") {
      if (filteredCustomers.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        highlightedIndex = (highlightedIndex - 1 + filteredCustomers.length) % filteredCustomers.length;
      }
      return;
    }

    if (e.key === "Enter") {
      if (filteredCustomers.length > 0 && filteredCustomers[highlightedIndex]) {
        e.preventDefault();
        e.stopPropagation();
        onSelect(filteredCustomers[highlightedIndex]);
      }
      return;
    }
  }
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    onkeydown={handleModalKeydown}
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <User class="w-4 h-4 text-blue-600" />
          <span>Pilih Pelanggan / Pasien (F8)</span>
        </h3>
        <button onclick={onClose} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Search Filter -->
      <div class="pb-1 flex-shrink-0">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={customerSearchInputEl}
            type="text"
            bind:value={customerSearchQuery}
            onkeydown={handleModalKeydown}
            placeholder="Cari nama pelanggan, kode, telepon, atau alamat..."
            class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
          />
          {#if customerSearchQuery}
            <button
              type="button"
              onclick={() => { customerSearchQuery = ""; customerSearchInputEl?.focus(); }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>
      </div>

      {#if filteredCustomers.length === 0}
        <div class="py-8 text-center text-slate-400 text-xs">
          Tidak ada pelanggan yang cocok dengan pencarian "{customerSearchQuery}".
        </div>
      {:else}
        <div class="space-y-2 max-h-80 overflow-y-auto text-xs">
          {#each filteredCustomers as cust, cIdx}
            <button
              type="button"
              onclick={() => onSelect(cust)}
              class="w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer {highlightedIndex === cIdx ? 'bg-blue-100 border-blue-400 ring-2 ring-blue-500/40 shadow-xs font-semibold' : selectedCustomerId === cust.id ? 'bg-blue-50/80 border-blue-300' : 'bg-slate-50 border-slate-200 hover:bg-blue-50'}"
            >
              <div>
                <div class="font-bold text-slate-900">{cust.name}</div>
                <div class="text-[10px] text-slate-500 font-mono">{cust.code} &bull; {cust.phone || "-"}</div>
                <div class="text-[10px] text-slate-400 truncate max-w-[220px]">{cust.address || "-"}</div>
              </div>
              <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase {cust.priceTier === 'wholesale' ? 'bg-purple-100 text-purple-700' : cust.priceTier === 'member' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}">
                {cust.priceTier}
              </span>
            </button>
          {/each}
        </div>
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
