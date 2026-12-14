<script lang="ts">
  import { CheckCircle2, Printer } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import ThermalReceiptPaper from "$lib/components/ui/ThermalReceiptPaper.svelte";
  import type { PengaturanState } from "../pengaturanController.svelte";

  let { ctrl }: { ctrl: PengaturanState } = $props();
</script>

<div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
  <!-- KOLOM KIRI: KONFIGURASI PERANGKAT KERAS -->
  <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
    <div class="border-b border-slate-100 pb-3">
      <h3 class="text-sm font-bold text-slate-800">Konfigurasi Perangkat Keras POS</h3>
      <p class="text-xs text-slate-500 mt-0.5">Pengaturan printer thermal ESC/POS (USB/Serial) dan pemicu laci uang elektrik (RJ11)</p>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
      <div>
        <label for="pr-type" class="font-bold text-slate-700 block mb-1">Tipe Koneksi Printer</label>
        <Select
          id="pr-type"
          value={ctrl.printerConnection}
          onchange={(val) => (ctrl.printerConnection = String(val))}
          options={[
            { value: "system", label: "System Dialog Print (Browser Default / Rekomendasi)" },
            { value: "serial", label: "Web Serial API (Direct USB Driver)" },
            { value: "network", label: "Network LAN / TCP Raw ESC/POS" }
          ]}
        />
      </div>
      <div>
        <label for="pr-width" class="font-bold text-slate-700 block mb-1">Lebar Kertas Struk</label>
        <Select
          id="pr-width"
          value={ctrl.printerPaperWidth}
          onchange={(val) => (ctrl.printerPaperWidth = val as "58mm" | "80mm")}
          options={[
            { value: "80mm", label: "80 mm (Standar Printer Kasir Besar)" },
            { value: "58mm", label: "58 mm (Printer Kasir Portabel / Bluetooth)" }
          ]}
        />
      </div>
      <div>
        <label for="pr-baud" class="font-bold text-slate-700 block mb-1">Baud Rate Serial</label>
        <input
          id="pr-baud"
          type="text"
          bind:value={ctrl.printerBaudRate}
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-xs"
        />
      </div>
      <div>
        <label for="pr-drawer" class="font-bold text-slate-700 block mb-1">Buka Laci Uang (RJ11 Cash Drawer)</label>
        <Select
          id="pr-drawer"
          value={ctrl.cashDrawerSetting}
          onchange={(val) => (ctrl.cashDrawerSetting = String(val))}
          options={[
            { value: "auto", label: "Otomatis Buka Setiap Transaksi Tunai Selesai" },
            { value: "manual", label: "Hanya Buka Manual via Tombol Kasir" },
            { value: "disabled", label: "Nonaktif" }
          ]}
        />
      </div>
    </div>

    <div class="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-xl text-blue-900 text-xs space-y-1.5">
      <span class="font-bold flex items-center gap-1.5 text-brand-blue-700">
        <CheckCircle2 class="w-3.5 h-3.5" />
        Sinkronisasi Desain Struk Dinamis
      </span>
      <p class="text-[11px] text-blue-700 leading-relaxed">
        Format tampilan struk di sebelah kanan adalah lembar kertas thermal nyata 100% yang identik dengan struk dialog printer saat kasir menekan tombol Cetak Struk (otomatis mengikuti Nama, Alamat, SIA, Apoteker, dan Footer tiap cabang).
      </p>
    </div>

    <div class="border-t border-slate-100 pt-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={!ctrl.canManageDevices || ctrl.isTestingPrinter}
        onclick={() => ctrl.handleTestPrint()}
        class="px-4 py-2.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 disabled:opacity-50 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
      >
        <Printer class="w-4 h-4" />
        <span>{ctrl.isTestingPrinter ? "Mencetak..." : "Uji Cetak Struk ke Printer Fisik"}</span>
      </button>
    </div>
  </div>

  <!-- KOLOM KANAN: LIVE PREVIEW KERTAS STRUK THERMAL -->
  <div class="lg:col-span-5 bg-slate-100/90 rounded-2xl border border-slate-200 p-5 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
      <div class="flex items-center gap-2">
        <Printer class="w-4 h-4 text-emerald-600" />
        <h4 class="text-xs font-bold text-slate-800 uppercase tracking-wider">Preview ({ctrl.printerPaperWidth})</h4>
      </div>
      <div class="flex items-center gap-2">
        {#if ctrl.branches.length > 1}
          <select
            aria-label="Pilih Cabang Preview Struk"
            value={ctrl.selectedBranch?.id || ""}
            onchange={(e) => {
              const id = (e.currentTarget as HTMLSelectElement).value;
              const found = ctrl.branches.find((b) => b.id === id);
              if (found) ctrl.selectedBranch = found;
            }}
            class="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-700 max-w-[140px] truncate"
          >
            {#each ctrl.branches as b}
              <option value={b.id}>{b.code} - {b.name}</option>
            {/each}
          </select>
        {/if}
        <div class="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold">
          <button
            type="button"
            onclick={() => (ctrl.printerPaperWidth = "80mm")}
            class="px-2 py-0.5 rounded transition-all cursor-pointer {ctrl.printerPaperWidth === '80mm' ? 'bg-brand-blue text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}"
          >
            80mm
          </button>
          <button
            type="button"
            onclick={() => (ctrl.printerPaperWidth = "58mm")}
            class="px-2 py-0.5 rounded transition-all cursor-pointer {ctrl.printerPaperWidth === '58mm' ? 'bg-brand-blue text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}"
          >
            58mm
          </button>
        </div>
      </div>
    </div>

    <div class="overflow-y-auto max-h-[520px] flex justify-center items-start py-2 no-scrollbar">
      <ThermalReceiptPaper receipt={ctrl.testReceiptData} paperWidth={ctrl.printerPaperWidth} />
    </div>
  </div>
</div>
