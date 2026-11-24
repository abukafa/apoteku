<script lang="ts">
  import { Truck, X, Check } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { Courier, CartItem } from "../types";

  let {
    open = $bindable(false),
    couriers = [],
    shippingCost = 0,
    cart = [],
    modalCourierName = $bindable(""),
    modalShippingCost = $bindable(0),
    modalDeliveryAddress = $bindable(""),
    modalDeliveryPhone = $bindable(""),
    onApply,
    onRemove,
    onClose
  }: {
    open?: boolean;
    couriers: Courier[];
    shippingCost?: number;
    cart: CartItem[];
    modalCourierName?: string;
    modalShippingCost?: number;
    modalDeliveryAddress?: string;
    modalDeliveryPhone?: string;
    onApply: () => void;
    onRemove: () => void;
    onClose: () => void;
  } = $props();

  let modalShippingAmountInputEl: HTMLInputElement | null = $state(null);
  let selectedCourierIndex = $state(0);

  function selectPresetCourier(c: Courier) {
    modalCourierName = c.name;
    modalShippingCost = Number(c.defaultFee || c.defaultCost || 0);
  }

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      if (couriers.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        selectedCourierIndex = (selectedCourierIndex + 1) % couriers.length;
        selectPresetCourier(couriers[selectedCourierIndex]);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      if (couriers.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        selectedCourierIndex = (selectedCourierIndex - 1 + couriers.length) % couriers.length;
        selectPresetCourier(couriers[selectedCourierIndex]);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      onApply();
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => {
        modalShippingAmountInputEl?.focus();
        modalShippingAmountInputEl?.select();
      }, 50);
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] my-auto animate-fadeIn">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center border border-orange-100 shadow-2xs">
            <Truck class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Biaya Ongkos Kirim & Kurir</span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pilih kurir / ekspedisi standar atau input ongkir manual ke keranjang.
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

      <!-- Presets from couriers -->
      <div class="py-3 flex-1 overflow-y-auto space-y-3">
        {#if couriers.length > 0}
          <div>
            <span class="text-[11px] font-bold text-slate-700 block mb-1.5">Pilihan Kurir & Ekspedisi Tersedia:</span>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {#each couriers as c}
                {@const isSelected = modalCourierName === c.name}
                <button
                  type="button"
                  onclick={() => selectPresetCourier(c)}
                  class="text-left p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between {isSelected ? 'bg-orange-50/80 border-orange-500 ring-2 ring-orange-500/20 shadow-xs' : 'bg-slate-50/70 hover:bg-white border-slate-200 hover:border-orange-300'}"
                >
                  <div class="flex items-start justify-between gap-1">
                    <span class="text-xs font-bold text-slate-800">{c.name}</span>
                    {#if c.code}
                      <span class="text-[9px] px-1.5 py-0.2 rounded bg-slate-200/70 text-slate-600 font-semibold">{c.code}</span>
                    {/if}
                  </div>
                  <div class="mt-1 flex items-center justify-between">
                    <span class="font-mono text-xs font-bold text-orange-700">Rp {Number(c.defaultFee || c.defaultCost || 0).toLocaleString("id-ID")}</span>
                    {#if isSelected}
                      <span class="text-[10px] text-orange-700 font-bold flex items-center gap-0.5"><Check class="w-3 h-3" /> Dipilih</span>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Custom / Edit Inputs -->
        <div class="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
          <span class="text-[11px] font-bold text-slate-700 block">Detail Pengiriman:</span>
          <div>
            <label for="pos-modal-courier-name" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nama Kurir / Ekspedisi:</label>
            <input
              id="pos-modal-courier-name"
              type="text"
              bind:value={modalCourierName}
              placeholder="Contoh: Kurir Internal Apotek, Grab, J&T..."
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-slate-800 font-medium"
            />
          </div>
          <div>
            <label for="pos-modal-shipping-amount" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nominal Ongkir (Rp):</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1.5 text-xs text-slate-400 font-mono">Rp</span>
              <input
                bind:this={modalShippingAmountInputEl}
                id="pos-modal-shipping-amount"
                type="number"
                min="0"
                step="500"
                bind:value={modalShippingCost}
                placeholder="0"
                class="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono font-bold text-slate-800 bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>
          <div>
            <label for="pos-modal-delivery-addr" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Alamat Tujuan Pengantaran (Opsional):</label>
            <input
              id="pos-modal-delivery-addr"
              type="text"
              bind:value={modalDeliveryAddress}
              placeholder="Jl. Perintis Kemerdekaan No. 12..."
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-slate-800 font-medium"
            />
          </div>
          <div>
            <label for="pos-modal-delivery-phone" class="text-[10px] text-slate-500 font-semibold block mb-0.5">No. Telepon / WhatsApp Penerima (Opsional):</label>
            <input
              id="pos-modal-delivery-phone"
              type="text"
              bind:value={modalDeliveryPhone}
              placeholder="08123456789"
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-slate-800 font-medium"
            />
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="flex items-center justify-between pt-3 border-t border-slate-100 flex-shrink-0">
        {#if shippingCost > 0 || modalShippingCost > 0 || cart.some(i => i.sku === "SYS-ONGKIR")}
          <button
            type="button"
            onclick={onRemove}
            class="px-3 py-1.5 text-xs font-bold text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            Hapus Ongkir
          </button>
        {:else}
          <div></div>
        {/if}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={onClose}
            class="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={onApply}
            class="px-4 py-1.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            Terapkan Ongkir
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
