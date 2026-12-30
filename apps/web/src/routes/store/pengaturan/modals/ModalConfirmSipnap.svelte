<script lang="ts">
  import { ShieldAlert } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

{#if ctrl.isConfirmingSipnapModal}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-start gap-3">
        <div class="p-3 bg-red-100 text-red-600 rounded-xl shrink-0">
          <ShieldAlert class="w-6 h-6" />
        </div>
        <div>
          <h4 class="text-sm font-bold text-slate-900">Konfirmasi Izin Stok 0 Golongan SIPNAP</h4>
          <p class="text-xs text-slate-500 mt-0.5">Narkotika, Psikotropika, & Prekursor Farmasi</p>
        </div>
      </div>

      <div class="p-3.5 bg-red-50 rounded-xl border border-red-200 text-xs text-red-900 space-y-2 leading-relaxed">
        <p>
          <strong>PERHATIAN KEPATUHAN HUKUM:</strong>
          Sesuai Permenkes & standar BPOM, mutasi obat golongan Narkotika, Psikotropika, dan Prekursor Farmasi wajib sinkron antara stok fisik dan kartu stok sistem untuk pelaporan SIPNAP.
        </p>
        <p class="text-[11px] text-red-800">
          Dengan mengaktifkan toggle ini, Anda selaku <strong>Superadmin / Owner</strong> mengizinkan kasir meloloskan penjualan saat stok tercatat 0, dan bertanggung jawab penuh untuk segera memasukkan faktur distributor PBF agar stok kembali normal.
        </p>
      </div>

      <div class="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          onclick={() => {
            ctrl.isConfirmingSipnapModal = false;
          }}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={() => {
            ctrl.tenantForm.allowZeroStockSipnap = true;
            ctrl.isConfirmingSipnapModal = false;
          }}
          class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors shadow-sm cursor-pointer"
        >
          Saya Paham & Tetap Aktifkan
        </button>
      </div>
    </div>
  </div>
{/if}
