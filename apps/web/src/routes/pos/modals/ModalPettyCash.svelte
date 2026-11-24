<script lang="ts">
  import { ArrowDownLeft, X, Store } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { authStore } from "$lib/stores/authStore.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import type { Branch } from "../types";

  let {
    open = $bindable(false),
    pettyCashCategory = $bindable("KONSUMSI"),
    pettyCashAmount = $bindable(0),
    pettyCashReason = $bindable(""),
    isSubmittingPettyCash = false,
    pettyCashBtnIndex = 0,
    selectedBranch = null,
    onSave,
    onClose
  }: {
    open?: boolean;
    pettyCashCategory?: string;
    pettyCashAmount?: number;
    pettyCashReason?: string;
    isSubmittingPettyCash?: boolean;
    pettyCashBtnIndex?: number;
    selectedBranch?: Branch | null;
    onSave: () => void;
    onClose: () => void;
  } = $props();

  let pettyCashAmountInputEl: HTMLInputElement | null = $state(null);

  const pettyCashCategories = [
    { value: "KONSUMSI", label: "Konsumsi Karyawan / Apotek" },
    { value: "ALAT_TULIS_KERTAS", label: "ATK / Kertas Struk Thermal / Label" },
    { value: "PLASTIK_KEMASAN", label: "Plastik Kresek / Klip Obat / Wadah Racik" },
    { value: "KEBERSIHAN", label: "Alat Kebersihan / Sabun / Tisu" },
    { value: "TRANSPORT", label: "Bensin / Parkir Operasional Apotek" },
    { value: "LAINNYA", label: "Pengeluaran Kas Kecil Lainnya" }
  ];

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "Enter" && (e.target as HTMLElement)?.tagName !== "TEXTAREA") {
      e.preventDefault();
      e.stopPropagation();
      onSave();
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => {
        pettyCashAmountInputEl?.focus();
        pettyCashAmountInputEl?.select();
      }, 50);
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
    tabindex="-1"
    onkeydown={handleModalKeydown}
    role="presentation"
  >
    <div
      class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto"
    >
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <ArrowDownLeft class="w-5 h-5 text-rose-600" />
          <span>Input Kas Keluar / Kas Kecil (F5)</span>
        </div>
        <button
          onclick={onClose}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg transition-colors cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <span class="font-bold text-slate-700 block mb-1">Jenis Arus Kas</span>
          <div class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-rose-600 flex items-center justify-between select-none">
            <span class="flex items-center gap-1.5">
              <span>Pengeluaran Kas (OUT)</span>
            </span>
          </div>
        </div>

        <div>
          <span class="font-bold text-slate-700 block mb-1">Sumber / Akun Kas</span>
          <div class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-amber-700 flex items-center justify-between select-none">
            <span>Kas Kecil / Laci Kasir (KAS_LACI)</span>
          </div>
        </div>

        <div class="col-span-2">
          <label for="pos-petty-cat" class="font-bold text-slate-700 block mb-1">Kategori Transaksi</label>
          <Select
            id="pos-petty-cat"
            value={pettyCashCategory}
            onchange={(val: string) => (pettyCashCategory = val)}
            options={pettyCashCategories}
          />
        </div>

        <div>
          <label for="pos-petty-amount" class="font-bold text-slate-700 block mb-1">Nominal (Rp)</label>
          <input
            bind:this={pettyCashAmountInputEl}
            id="pos-petty-amount"
            type="number"
            min="500"
            step="500"
            bind:value={pettyCashAmount}
            placeholder="0"
            onkeydown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSave();
              }
            }}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-rose-600 text-sm focus:bg-white focus:ring-2 focus:ring-rose-500"
          />
          {#if pettyCashAmount > 0}
            <span class="pl-1 text-[11px] font-mono font-semibold text-slate-500 block mt-1">
              Rp {pettyCashAmount.toLocaleString("id-ID")}
            </span>
          {/if}
        </div>

        <div>
          <span class="font-bold text-slate-700 block mb-1">Cabang Apotek</span>
          <div class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between select-none">
            <div class="flex items-center gap-1.5 truncate">
              <Store class="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span class="truncate">{selectedBranch?.name || authStore.user?.branchName || "Cabang Utama"}</span>
            </div>
            <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-mono shrink-0">Terkunci</span>
          </div>
        </div>

        <div class="col-span-2">
          <label for="pos-petty-desc" class="font-bold text-slate-700 block mb-1">Keterangan Lengkap</label>
          <textarea
            id="pos-petty-desc"
            rows="2"
            bind:value={pettyCashReason}
            placeholder="Contoh: Beli 5 roll kertas thermal 80mm kasir, plastik kresek apotek..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:ring-2 focus:ring-amber-500"
          ></textarea>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={onClose}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition-all cursor-pointer {pettyCashBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={onSave}
          disabled={isSubmittingPettyCash}
          class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 transition-all cursor-pointer {pettyCashBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-rose-500 scale-[1.01]' : ''}"
        >
          {isSubmittingPettyCash ? "Menyimpan..." : "Simpan ke Buku Kas"}
        </button>
      </div>
    </div>
  </div>
{/if}
