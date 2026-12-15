<script lang="ts">
  import { Printer } from "lucide-svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import type { PelayananState } from "../pelayananController.svelte";

  let { state }: { state: PelayananState } = $props();
</script>

<div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
  <!-- FORM CUSTOMIZER ETIKET -->
  <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
    <div class="flex items-center justify-between border-b border-slate-100 pb-3">
      <div class="font-bold text-slate-900 text-sm flex items-center gap-2">
        <Printer class="w-4 h-4 text-brand-blue" />
        <span>Kustomisasi Etiket Obat</span>
      </div>
      <span class="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
        58mm x 40mm
      </span>
    </div>

    <div class="grid grid-cols-2 gap-3 text-xs">
      <div>
        <label for="gen-type" class="font-bold text-slate-700 block mb-1">Jenis Etiket</label>
        <Select
          id="gen-type"
          value={state.selectedEtiket.type}
          onchange={(val) => (state.selectedEtiket.type = val as "PUTIH" | "BIRU")}
          options={[
            { value: "PUTIH", label: "Etiket Putih (Obat Dalam)" },
            { value: "BIRU", label: "Etiket Biru (Obat Luar)" }
          ]}
        />
      </div>
      <div>
        <label for="gen-no" class="font-bold text-slate-700 block mb-1">Nomor Resep</label>
        <input
          id="gen-no"
          type="text"
          bind:value={state.selectedEtiket.recipeNumber}
          placeholder="RSP-..."
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
        />
      </div>
      <div class="col-span-2">
        <label for="gen-patient" class="font-bold text-slate-700 block mb-1">Nama Pasien</label>
        <input
          id="gen-patient"
          type="text"
          bind:value={state.selectedEtiket.patientName}
          placeholder="Nama pasien penerima obat..."
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
        />
      </div>
      <div class="col-span-2">
        <label for="gen-drug" class="font-bold text-slate-700 block mb-1">Nama Obat / Sediaan Racikan</label>
        <input
          id="gen-drug"
          type="text"
          bind:value={state.selectedEtiket.drugName}
          placeholder="Nama obat atau ringkasan racikan..."
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
        />
      </div>
      <div>
        <label for="gen-signa" class="font-bold text-slate-700 block mb-1">Aturan Pakai (Signa)</label>
        <input
          id="gen-signa"
          type="text"
          bind:value={state.selectedEtiket.signa}
          placeholder="Contoh: 3 x Sehari 1 Kapsul"
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-brand-blue"
        />
      </div>
      <div>
        <label for="gen-inst" class="font-bold text-slate-700 block mb-1">Waktu / Instruksi</label>
        <input
          id="gen-inst"
          type="text"
          bind:value={state.selectedEtiket.instruction}
          placeholder="Sesudah Makan"
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
        />
      </div>
      <div>
        <label for="gen-date" class="font-bold text-slate-700 block mb-1">Tanggal Pelayanan</label>
        <input
          id="gen-date"
          type="text"
          bind:value={state.selectedEtiket.date}
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
        />
      </div>
      <div>
        <label for="gen-bud" class="font-bold text-slate-700 block mb-1">Batas Simpan (BUD/ED)</label>
        <input
          id="gen-bud"
          type="text"
          bind:value={state.selectedEtiket.budDate}
          class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
        />
      </div>
    </div>

    <div class="pt-2 flex justify-end">
      <button
        type="button"
        onclick={state.openManualEtiketModal}
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white text-xs font-bold shadow-xs"
      >
        <Printer class="w-4 h-4" />
        <span>Cetak Label Etiket</span>
      </button>
    </div>
  </div>

  <!-- DUAL LIVE PREVIEW: PUTIH & BIRU -->
  <div class="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
    <!-- ETIKET PUTIH (OBAT DALAM) -->
    <div class="bg-white rounded-2xl border-2 {state.selectedEtiket.type === 'PUTIH' ? 'border-brand-blue ring-4 ring-blue-500/10' : 'border-slate-200'} shadow-sm p-6 space-y-4">
      <div class="text-center border-b-2 border-slate-800 pb-3">
        <div class="font-black text-sm text-slate-900 tracking-tight uppercase">{state.selectedEtiket.branchName}</div>
        {#if state.selectedEtiket.branchAddress}
          <div class="text-[10px] text-slate-600">{state.selectedEtiket.branchAddress}</div>
        {/if}
        <div class="text-[10px] text-slate-600">
          {state.selectedEtiket.branchPhone ? `Telp: ${state.selectedEtiket.branchPhone} | ` : ""}Apoteker: {state.selectedEtiket.pharmacistName}
        </div>
      </div>

      <div class="space-y-2 text-xs">
        <div class="flex justify-between border-b border-dashed border-slate-200 pb-1">
          <span>No: <strong>{state.selectedEtiket.recipeNumber || "-"}</strong></span>
          <span>Tgl: <strong>{state.selectedEtiket.date}</strong></span>
        </div>
        <div>Pasien: <strong class="text-slate-900 text-sm">{state.selectedEtiket.patientName || "-"}</strong></div>
        <div class="py-3 text-center bg-blue-50/50 rounded-xl border border-blue-100 font-extrabold text-brand-blue text-sm">
          {state.selectedEtiket.signa || "Aturan pakai..."}<br />
          <span class="text-xs font-semibold text-slate-600">{state.selectedEtiket.instruction || "-"}</span>
        </div>
        <div class="flex justify-between text-[11px] text-slate-600 pt-1">
          <span>Obat: <strong>{state.selectedEtiket.drugName || "-"}</strong></span>
        </div>
        <div class="text-[10px] text-slate-400 font-mono">
          Baik digunakan sebelum (BUD): {state.selectedEtiket.budDate}
        </div>
      </div>

      <div class="text-center text-[10px] text-slate-500 pt-2 border-t border-slate-100 font-bold uppercase">
        ETIKET OBAT DALAM (PUTIH)
      </div>
    </div>

    <!-- ETIKET BIRU (OBAT LUAR) -->
    <div class="bg-blue-50/70 rounded-2xl border-2 {state.selectedEtiket.type === 'BIRU' ? 'border-blue-600 ring-4 ring-blue-500/15' : 'border-blue-300'} shadow-sm p-6 space-y-4">
      <div class="text-center border-b-2 border-blue-800 pb-3">
        <div class="font-black text-sm text-blue-950 tracking-tight uppercase">{state.selectedEtiket.branchName}</div>
        {#if state.selectedEtiket.branchAddress}
          <div class="text-[10px] text-blue-800">{state.selectedEtiket.branchAddress}</div>
        {/if}
        <div class="text-[10px] text-blue-800">
          {state.selectedEtiket.branchPhone ? `Telp: ${state.selectedEtiket.branchPhone} | ` : ""}Apoteker: {state.selectedEtiket.pharmacistName}
        </div>
      </div>

      <div class="space-y-2 text-xs">
        <div class="flex justify-between border-b border-dashed border-blue-200 pb-1">
          <span>No: <strong>{state.selectedEtiket.recipeNumber || "-"}</strong></span>
          <span>Tgl: <strong>{state.selectedEtiket.date}</strong></span>
        </div>
        <div>Pasien: <strong class="text-blue-950 text-sm">{state.selectedEtiket.patientName || "-"}</strong></div>
        <div class="py-3 text-center bg-white rounded-xl border border-blue-200 font-extrabold text-blue-900 text-sm">
          {state.selectedEtiket.signa || "Oleskan / gunakan sesuai petunjuk"}<br />
          <span class="text-xs font-semibold text-blue-700">
            {state.selectedEtiket.instruction || "Pemakaian Luar"}
          </span>
        </div>
        <div class="text-[11px] text-blue-900">
          Obat: <strong>{state.selectedEtiket.drugName || "-"}</strong>
        </div>
        <div class="text-[10px] text-blue-700 font-mono">
          Baik digunakan sebelum (BUD): {state.selectedEtiket.budDate}
        </div>
      </div>

      <div class="text-center text-[10px] text-brand-red-600 pt-2 border-t border-blue-200 font-black uppercase tracking-wider">
        OBAT LUAR - TIDAK BOLEH DITELAN
      </div>
    </div>
  </div>
</div>
