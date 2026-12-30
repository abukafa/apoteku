<script lang="ts">
  import { Clock, X, CheckCircle2, AlertCircle, Banknote, Settings } from "lucide-svelte";
  import { formatBranchShiftLabel } from "@apoteku/core";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import CashDenominationCounter from "$lib/components/pos/CashDenominationCounter.svelte";
  import type { BranchShiftOption, CashierShift, DenominationCounts } from "../types";
    import { RupiahSign } from "$lib/components/icons";

  let {
    open = $bindable(false),
    activeShift = null,
    branchShifts = [],
    isLoadingBranchShifts = false,
    selectedBranchId = "",
    selectedBranchName = "",
    canConfigureShifts = false,
    shiftClosureSuccess = "",
    selectedShiftValue = $bindable(""),
    shiftInitialCash = $bindable(0),
    shiftNotes = $bindable(""),
    shiftCloseMode = $bindable("DENOMINATION"),
    shiftDenomCounts = $bindable({
      pas100k: 0,
      pas50k: 0,
      pas20k: 0,
      pas10k: 0,
      pas5k: 0,
      pas2k: 0,
      pas1k: 0,
      koin1k: 0,
      koin500: 0,
      koin200: 0,
      koin100: 0
    }),
    shiftActualCash = $bindable(0),
    shiftCashSales = 0,
    shiftPettyCashOut = 0,
    shiftPettyCashIn = 0,
    shiftCashRefunds = 0,
    shiftExpectedCash = 0,
    shiftDiscrepancy = 0,
    shiftModalBtnIndex = 0,
    onOpenShift,
    onCloseShift
  }: {
    open?: boolean;
    activeShift?: CashierShift | null;
    branchShifts?: BranchShiftOption[];
    isLoadingBranchShifts?: boolean;
    selectedBranchId?: string;
    selectedBranchName?: string;
    canConfigureShifts?: boolean;
    shiftClosureSuccess?: string;
    selectedShiftValue?: string;
    shiftInitialCash?: number;
    shiftNotes?: string;
    shiftCloseMode?: "DIRECT" | "DENOMINATION";
    shiftDenomCounts?: DenominationCounts;
    shiftActualCash?: number;
    shiftCashSales?: number;
    shiftPettyCashOut?: number;
    shiftPettyCashIn?: number;
    shiftCashRefunds?: number;
    shiftExpectedCash?: number;
    shiftDiscrepancy?: number;
    shiftModalBtnIndex?: number;
    onOpenShift: () => void;
    onCloseShift: () => void;
  } = $props();

  const shiftSelectOptions = $derived(
    branchShifts.map((s) => ({
      value: s.id,
      label: formatBranchShiftLabel(s)
    }))
  );
  const hasConfiguredShifts = $derived(shiftSelectOptions.length > 0);
  const canSubmitOpenShift = $derived(
    !isLoadingBranchShifts && hasConfiguredShifts && Boolean(selectedShiftValue)
  );
  const settingsShiftHref = $derived(
    selectedBranchId
      ? `/store/pengaturan?tab=cabang&branch_id=${encodeURIComponent(selectedBranchId)}`
      : "/store/pengaturan?tab=cabang"
  );

  let shiftInitialCashInputEl: HTMLInputElement | null = $state(null);
  let shiftActualCashInputEl: HTMLInputElement | null = $state(null);

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      open = false;
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (activeShift) {
        const target = e.target as HTMLElement;
        if (target.tagName !== "INPUT" && target.tagName !== "TEXTAREA") {
          e.preventDefault();
          e.stopPropagation();
          shiftCloseMode = shiftCloseMode === "DENOMINATION" ? "DIRECT" : "DENOMINATION";
        }
      }
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => {
        if (!activeShift) {
          shiftInitialCashInputEl?.focus();
          shiftInitialCashInputEl?.select();
        } else if (shiftCloseMode === "DIRECT") {
          shiftActualCashInputEl?.focus();
          shiftActualCashInputEl?.select();
        }
      }, 50);
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
    tabindex="-1"
    onkeydown={handleModalKeydown}
  >
    <div class="bg-white rounded-2xl {activeShift && shiftCloseMode === 'DENOMINATION' ? 'max-w-xl' : 'max-w-md'} w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto max-h-[92vh] flex flex-col">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100 flex-shrink-0">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Clock class="w-4 h-4 text-blue-600" />
          <span>Rekonsiliasi & Shift Kasir (F10)</span>
        </h3>
        <button onclick={() => (open = false)} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer" aria-label="Tutup Modal Shift">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if shiftClosureSuccess}
        <div class="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold border border-emerald-200 flex items-center gap-2">
          <CheckCircle2 class="w-4 h-4 text-emerald-600" />
          <span>{shiftClosureSuccess}</span>
        </div>
      {:else if !activeShift}
        <!-- BUKA SHIFT -->
        <div class="space-y-3 text-xs overflow-y-auto pr-1">
          {#if !isLoadingBranchShifts && !hasConfiguredShifts}
            <div class="bg-rose-50 p-3 rounded-xl border border-rose-200 text-rose-900 space-y-2">
              <span class="font-bold flex items-center gap-1.5">
                <AlertCircle class="w-4 h-4 text-rose-600 shrink-0" />
                Jadwal Shift Cabang Belum Diatur
              </span>
              <p class="text-[11px] text-rose-800 leading-relaxed">
                Cabang <strong>{selectedBranchName || "ini"}</strong> belum memiliki jadwal shift aktif.
                Tambahkan jadwal shift terlebih dahulu.
              </p>
              {#if canConfigureShifts}
                <a
                  href={settingsShiftHref}
                  onclick={() => (open = false)}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] transition-colors"
                >
                  <Settings class="w-3.5 h-3.5" />
                  <span>Atur Jadwal Shift di Pengaturan Cabang</span>
                </a>
              {/if}
            </div>
          {:else}
            <div class="bg-amber-50 p-3 rounded-xl border border-amber-200 text-amber-900 space-y-1">
              <span class="font-bold flex items-center gap-1.5">
                <AlertCircle class="w-4 h-4 text-amber-600" />
                Shift Kasir Belum Dibuka
              </span>
              <p class="text-[11px] text-amber-700">
                Pilih jadwal shift kerja cabang Anda dan masukkan modal awal kas di laci untuk memulai transaksi.
              </p>
            </div>
          {/if}

          <div>
            <label for="pos-shift-select" class="font-bold text-slate-700 block mb-1">Pilihan Shift:</label>
            <Select
              id="pos-shift-select"
              bind:value={selectedShiftValue}
              options={shiftSelectOptions}
              placeholder={isLoadingBranchShifts ? "Memuat jadwal shift cabang..." : "Belum ada jadwal shift di cabang ini"}
              disabled={isLoadingBranchShifts || !hasConfiguredShifts}
            />
          </div>

          <div>
            <label for="pos-shift-initial-cash" class="font-bold text-slate-700 block mb-1">Modal Awal Kas di Laci (Rp):</label>
            <input
              bind:this={shiftInitialCashInputEl}
              id="pos-shift-initial-cash"
              type="number"
              bind:value={shiftInitialCash}
              onkeydown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (canSubmitOpenShift) {
                    onOpenShift();
                  }
                }
              }}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
            />
          </div>

          <div>
            <label for="pos-shift-notes-input" class="font-bold text-slate-700 block mb-1">Catatan Buka Shift (Opsional):</label>
            <input
              id="pos-shift-notes-input"
              type="text"
              bind:value={shiftNotes}
              placeholder="Contoh: Pecahan uang kecil..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
          <button
            type="button"
            onclick={() => (open = false)}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all cursor-pointer {shiftModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!canSubmitOpenShift}
            onclick={onOpenShift}
            class="px-4 py-2 rounded-xl bg-[#0c2e7a] hover:bg-[#091b42] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-xs transition-all cursor-pointer {shiftModalBtnIndex === 1 && canSubmitOpenShift ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Buka Shift Sekarang
          </button>
        </div>
      {:else}
        <!-- TUTUP SHIFT -->
        <div class="space-y-3 text-xs overflow-y-auto scrollbar-minimalist pr-1">
          <!-- RINGKASAN DATA SISTEM -->
          <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1.5">
            <div class="flex justify-between text-slate-600">
              <span>Modal Awal Kas:</span>
              <span class="font-mono font-bold text-slate-800">Rp {shiftInitialCash.toLocaleString("id-ID")}</span>
            </div>
            <div class="flex justify-between text-slate-600">
              <span>Penjualan Tunai:</span>
              <span class="font-mono font-bold text-emerald-600">+ Rp {shiftCashSales.toLocaleString("id-ID")}</span>
            </div>
            {#if shiftPettyCashOut > 0}
              <div class="flex justify-between text-amber-800">
                <span>Pengeluaran Kas Kecil:</span>
                <span class="font-mono font-bold text-red-600">- Rp {shiftPettyCashOut.toLocaleString("id-ID")}</span>
              </div>
            {/if}
            {#if shiftPettyCashIn > 0}
              <div class="flex justify-between text-emerald-800">
                <span>Pemasukan Kas Kecil:</span>
                <span class="font-mono font-bold text-emerald-600">+ Rp {shiftPettyCashIn.toLocaleString("id-ID")}</span>
              </div>
            {/if}
            {#if shiftCashRefunds > 0}
              <div class="flex justify-between text-rose-800">
                <span>Retur Tunai:</span>
                <span class="font-mono font-bold text-rose-600">- Rp {shiftCashRefunds.toLocaleString("id-ID")}</span>
              </div>
            {/if}
            <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-blue-900">
              <span>Uang Seharusnya di Laci (Expected):</span>
              <span class="font-mono text-sm">Rp {shiftExpectedCash.toLocaleString("id-ID")}</span>
            </div>
          </div>

          <!-- TAB SWITCH: HITUNG PECAHAN VS MANUAL -->
          <div class="flex items-center p-1 bg-slate-100 rounded-xl gap-1">
            <button
              type="button"
              onclick={() => (shiftCloseMode = "DENOMINATION")}
              class="flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer {shiftCloseMode === 'DENOMINATION' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}"
            >
              <Banknote class="w-3.5 h-3.5" />
              Hitung Pecahan
            </button>
            <button
              type="button"
              onclick={() => (shiftCloseMode = "DIRECT")}
              class="flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer {shiftCloseMode === 'DIRECT' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}"
            >
              <RupiahSign class="w-3.5 h-3.5" />
              Input Manual
            </button>
          </div>

          <!-- MODE HITUNG PECAHAN -->
          {#if shiftCloseMode === "DENOMINATION"}
            <CashDenominationCounter
              bind:counts={shiftDenomCounts}
              expectedCash={shiftExpectedCash}
              onTotalChange={(tot: number) => {
                shiftActualCash = tot;
              }}
            />
          {:else}
            <!-- MODE INPUT LANGSUNG -->
            <div>
              <label for="pos-shift-actual-cash" class="font-bold text-slate-700 block mb-1">Fisik Kas Aktual di Laci (Rp):</label>
              <input
                bind:this={shiftActualCashInputEl}
                id="pos-shift-actual-cash"
                type="number"
                bind:value={shiftActualCash}
                onkeydown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    onCloseShift();
                  }
                }}
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
              />
            </div>

            <div class="p-2.5 rounded-xl border text-xs font-bold flex justify-between items-center {shiftDiscrepancy === 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'}">
              <span>Selisih Kas Fisik:</span>
              <span class="font-mono">{shiftDiscrepancy === 0 ? 'Seimbang (Rp 0)' : `Selisih Rp ${shiftDiscrepancy.toLocaleString('id-ID')}`}</span>
            </div>
          {/if}

          <!-- CATATAN TAMBAHAN -->
          <div>
            <label for="pos-shift-close-notes" class="font-bold text-slate-700 block mb-1">Catatan Tambahan (Opsional):</label>
            <input
              id="pos-shift-close-notes"
              type="text"
              bind:value={shiftNotes}
              placeholder="Keterangan kondisi kasir / selisih jika ada..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
          <button
            type="button"
            onclick={() => (open = false)}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all cursor-pointer {shiftModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={onCloseShift}
            class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-all cursor-pointer {shiftModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-red-500 scale-[1.01]' : ''}"
          >
            Tutup Shift Kasir
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}
