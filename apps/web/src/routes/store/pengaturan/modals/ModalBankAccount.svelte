<script lang="ts">
  import { CreditCard, X } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

{#if ctrl.isBankModalOpen}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-brand-blue text-white flex items-center justify-center">
            <CreditCard class="w-4 h-4" />
          </div>
          <div>
            <h4 class="text-sm font-bold text-slate-800">
              {ctrl.editingBankIndex !== null ? "Edit Rekening Bank" : "Tambah Rekening Bank Baru"}
            </h4>
            <p class="text-[11px] text-slate-500">
              Rekening operasional penerimaan & pengeluaran apotek
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (ctrl.isBankModalOpen = false)}
          class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        {#if ctrl.bankModalError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl">
            {ctrl.bankModalError}
          </div>
        {/if}

        <div>
          <label for="modal-bank-name" class="font-bold text-slate-700 block mb-1">Nama Bank / Institusi</label>
          <div class="flex flex-wrap gap-1.5 mb-2">
            {#each ["BRI", "Mandiri", "BSI", "BNI", "BCA", "BJB"] as quickBank}
              <button
                type="button"
                onclick={() => (ctrl.bankAccountForm.bank = quickBank)}
                class="px-2.5 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer {ctrl.bankAccountForm.bank.toUpperCase() === quickBank.toUpperCase()
                  ? 'border-brand-blue bg-blue-50 text-brand-blue shadow-xs'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 bg-white'}"
              >
                {quickBank}
              </button>
            {/each}
          </div>
          <input
            id="modal-bank-name"
            type="text"
            bind:value={ctrl.bankAccountForm.bank}
            placeholder="Contoh: BRI, Mandiri, BSI, atau Bank Lainnya"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 text-xs focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div>
          <label for="modal-acc-no" class="font-bold text-slate-700 block mb-1">Nomor Rekening</label>
          <input
            id="modal-acc-no"
            type="text"
            bind:value={ctrl.bankAccountForm.accountNumber}
            placeholder="Contoh: 0123-01-000456-50-8 atau 1310098765432"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-800 text-xs focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div>
          <label for="modal-acc-holder" class="font-bold text-slate-700 block mb-1">Atas Nama Rekening</label>
          <input
            id="modal-acc-holder"
            type="text"
            bind:value={ctrl.bankAccountForm.accountHolder}
            placeholder="Contoh: Apotek Hafidz Farma"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 text-xs focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div class="pt-2">
          <label class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer">
            <input
              type="checkbox"
              bind:checked={ctrl.bankAccountForm.isDefault}
              class="w-4 h-4 rounded text-brand-blue focus:ring-brand-blue cursor-pointer"
            />
            <div class="text-xs">
              <span class="font-bold text-slate-800 block">Jadikan Rekening Utama</span>
              <span class="text-[11px] text-slate-500 block">
                Rekening ini akan dicetak pada struk kasir, faktur penjualan, dan tujuan auto-sweep QRIS.
              </span>
            </div>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (ctrl.isBankModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => ctrl.handleSaveBankAccount()}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white font-bold cursor-pointer"
          >
            {ctrl.editingBankIndex !== null ? "Simpan Perubahan" : "Tambahkan Rekening"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}
