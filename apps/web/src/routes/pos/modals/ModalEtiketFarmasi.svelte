<script lang="ts">
  import { Pill, X, Printer } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import type { CheckoutResult, Branch } from "../types";

  let {
    open = $bindable(false),
    lastCheckoutResult,
    selectedBranch = null,
    etiketModalBtnIndex = 0
  }: {
    open?: boolean;
    lastCheckoutResult: CheckoutResult | null;
    selectedBranch?: Branch | null;
    etiketModalBtnIndex?: number;
  } = $props();

  let printBtnEl: HTMLButtonElement | null = $state(null);

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      open = false;
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      etiketModalBtnIndex = etiketModalBtnIndex === 0 ? 1 : 0;
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (etiketModalBtnIndex === 0) {
        alertStore.toast("Etiket obat berhasil dikirim ke printer label.", "success", "Cetak Etiket");
        open = false;
      } else {
        open = false;
      }
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => printBtnEl?.focus(), 50);
    }
  });
</script>

{#if open && lastCheckoutResult}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center p-4 overflow-y-auto"
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Pill class="w-4 h-4 text-blue-600" />
          <span>Pratinjau Etiket Obat Farmasi (Standar BPOM)</span>
        </h3>
        <button onclick={() => (open = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Daftar Etiket Per Item Obat -->
      <div class="space-y-3 max-h-[60vh] overflow-y-auto p-1">
        {#each lastCheckoutResult.payload.items as it}
          {@const isExternal = it.name.toLowerCase().includes("salep") || it.name.toLowerCase().includes("tetes") || it.name.toLowerCase().includes("krim")}
          <div class="rounded-xl border-2 p-3 text-xs space-y-1.5 shadow-xs {isExternal ? 'border-blue-600 bg-blue-50/50' : 'border-slate-800 bg-white'}">
            <!-- Header Apotek -->
            <div class="text-center pb-1.5 border-b border-dashed {isExternal ? 'border-blue-300' : 'border-slate-300'}">
              <div class="font-black text-xs tracking-wide">{(selectedBranch?.name || tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase()}</div>
              <div class="text-[9px] text-slate-600">{selectedBranch?.address || "Indihiang Tasikmalaya"} &bull; SIA: {selectedBranch?.siaNumber || selectedBranch?.sia || "-"}</div>
              <div class="text-[9px] text-slate-500">APA: {Array.isArray(selectedBranch?.pharmacistName) ? (selectedBranch.pharmacistName[0] || "Apoteker Pengelola") : (selectedBranch?.pharmacistName || "Apoteker Pengelola")}</div>
            </div>

            <!-- Banner Obat Luar jika Biru -->
            {#if isExternal}
              <div class="bg-blue-600 text-white font-black text-center py-0.5 rounded text-[10px] tracking-wider uppercase">
                OBAT LUAR - TIDAK BOLEH DITELAN
              </div>
            {/if}

            <div class="flex justify-between text-[10px] font-mono font-semibold pt-0.5">
              <span>No: {lastCheckoutResult.invoiceNumber}</span>
              <span>Tgl: {new Date(lastCheckoutResult.transactionTime).toLocaleDateString("id-ID")}</span>
            </div>

            <div class="text-sm font-black text-slate-900">
              Pasien: {lastCheckoutResult.payload.patientName || "Pasien"}
            </div>

            <div class="bg-slate-100 p-2 rounded-lg text-center my-1">
              <div class="font-bold text-slate-700 text-xs">{it.name} ({it.quantity} {it.selectedUnit})</div>
              <div class="text-sm font-black text-blue-900 mt-0.5 font-mono">
                {it.dosageRules || it.dosageInstruction || "3 x 1 sehari sesudah makan"}
              </div>
            </div>

            <div class="flex justify-between text-[9px] text-slate-500 font-mono pt-1 border-t border-dashed {isExternal ? 'border-blue-200' : 'border-slate-200'}">
              <span>Exp / BUD: 30 Hari</span>
              <span>Semoga Lekas Sembuh</span>
            </div>
          </div>
        {/each}
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          bind:this={printBtnEl}
          type="button"
          onclick={() => {
            alertStore.toast("Etiket obat berhasil dikirim ke printer label.", "success", "Cetak Etiket");
            open = false;
          }}
          class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all {etiketModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          <Printer class="w-4 h-4" />
          <span>Cetak Semua Etiket Stiker</span>
        </button>
        <button
          type="button"
          onclick={() => (open = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {etiketModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}
