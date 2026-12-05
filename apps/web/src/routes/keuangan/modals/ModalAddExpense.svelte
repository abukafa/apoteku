<script lang="ts">
  import { ArrowDownLeft, X, Store } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

{#if finance.isAddExpenseModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) finance.isAddExpenseModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <ArrowDownLeft class="w-5 h-5 text-brand-red-600" />
          <span>Catat Mutasi Kas Kecil & Operasional</span>
        </div>
        <button
          onclick={() => (finance.isAddExpenseModalOpen = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label for="exp-type" class="font-bold text-slate-700 block mb-1">Jenis Arus Kas</label>
          <Select
            id="exp-type"
            value={finance.expenseForm.type}
            onchange={(val) => (finance.expenseForm.type = val as "IN" | "OUT")}
            options={[
              { value: "OUT", label: "Pengeluaran Kas (OUT)" },
              { value: "IN", label: "Pemasukan / Tambah Modal (IN)" }
            ]}
          />
        </div>

        <div>
          <label for="exp-acc" class="font-bold text-slate-700 block mb-1">Sumber / Akun Kas</label>
          <Select
            id="exp-acc"
            value={finance.expenseForm.account}
            onchange={(val) =>
              (finance.expenseForm.account = String(val))}
            options={[
              { value: "KAS_LACI", label: "Kas Kecil / Laci Kasir" },
              { value: "KAS_BRANKAS", label: "Kas Brankas Apotek" },
              ...(tenantStore.current.bankAccounts && tenantStore.current.bankAccounts.length > 0
                ? tenantStore.current.bankAccounts.map((a) => ({
                    value: `BANK_${a.bank.toUpperCase()}`,
                    label: `Rekening ${a.bank} (${a.accountNumber})`
                  }))
                : [{ value: "BANK_TRANSFER", label: "Rekening Bank Operasional" }])
            ]}
          />
          {#if finance.expenseForm.account === "KAS_LACI"}
            <span class="pl-2 text-[10px] text-amber-600 block mt-1 font-medium leading-tight">
              Memotong/menambah saldo kas kecil.
            </span>
          {:else if finance.expenseForm.account === "KAS_BRANKAS"}
            <span class="pl-2 text-[10px] text-slate-500 block mt-1 font-medium leading-tight">
              Kas brankas apotek/pusat.
            </span>
          {:else}
            <span class="pl-2 text-[10px] text-blue-600 block mt-1 font-medium leading-tight">
              Mutasi rekening bank.
            </span>
          {/if}
        </div>

        <div class="col-span-2">
          <label for="exp-cat" class="font-bold text-slate-700 block mb-1">Kategori Transaksi</label>
          <Select
            id="exp-cat"
            value={finance.expenseForm.category}
            onchange={(val) => (finance.expenseForm.category = val)}
            options={[
              "Perlengkapan Kasir (Kertas, Plastik, ATK)",
              "Kebersihan & Operasional",
              "Konsumsi Karyawan",
              "Listrik, Air & Internet",
              "Sewa & Pemeliharaan Gedung",
              "Biaya Lain-Lain",
              "Tambah Modal Laci Kasir"
            ]}
          />
        </div>

        <div>
          <label for="exp-amount" class="font-bold text-slate-700 block mb-1">Nominal (Rp)</label>
          <input
            id="exp-amount"
            type="number"
            min="1000"
            bind:value={finance.expenseForm.amount}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-red-600"
          />
        </div>

        <div>
          {#if authStore.canSelectBranch}
            <label for="exp-branch" class="font-bold text-slate-700 block mb-1">Cabang Apotek</label>
            <Select
              id="exp-branch"
              value={finance.expenseForm.branchId}
              onchange={(val) => (finance.expenseForm.branchId = val)}
              options={finance.branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          {:else}
            <span class="font-bold text-slate-700 block mb-1">Cabang Apotek</span>
            <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
              <Store class="w-4 h-4 text-brand-blue" />
              <span>{authStore.user?.branchName || finance.branches.find((b) => b.id === finance.expenseForm.branchId)?.name || "Cabang Utama"}</span>
            </div>
          {/if}
        </div>

        <div class="col-span-2">
          <label for="exp-desc" class="font-bold text-slate-700 block mb-1">Keterangan Lengkap</label>
          <textarea
            id="exp-desc"
            rows="2"
            bind:value={finance.expenseForm.description}
            placeholder="Contoh: Beli 5 roll kertas thermal 80mm kasir..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
          ></textarea>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (finance.isAddExpenseModalOpen = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => finance.handleSaveExpense()}
          disabled={finance.isSubmittingExpense}
          class="px-4 py-2 rounded-xl bg-brand-red-600 hover:bg-brand-red-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 cursor-pointer"
        >
          {finance.isSubmittingExpense ? "Menyimpan..." : "Simpan ke Buku Kas"}
        </button>
      </div>
    </div>
  </div>
{/if}
