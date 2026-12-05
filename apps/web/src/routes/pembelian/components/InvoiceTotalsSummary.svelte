<script lang="ts">
  import { formatRupiah } from "@apoteku/core";

  let {
    subtotalBruto = 0,
    totalDiscount = 0,
    taxIncluded = $bindable(true),
    taxAmount = 0,
    grandTotal = 0
  }: {
    subtotalBruto: number;
    totalDiscount: number;
    taxIncluded: boolean;
    taxAmount: number;
    grandTotal: number;
  } = $props();
</script>

<div class="flex flex-col sm:flex-row justify-between items-start gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
  <div class="text-[11px] text-slate-500 space-y-1">
    <div>• Tanggal jatuh tempo dihitung otomatis sesuai TOP distributor PBF.</div>
    <div>• Nomor batch & kadaluarsa langsung masuk ke stok FEFO cabang penerima.</div>
    <div class="flex items-center gap-2 pt-2">
      <input
        type="checkbox"
        id="inv-tax-summary"
        bind:checked={taxIncluded}
        class="rounded text-brand-blue focus:ring-brand-blue cursor-pointer"
      />
      <label for="inv-tax-summary" class="font-bold text-slate-700 select-none cursor-pointer text-xs">
        PPN 11% (Faktur Pajak)
      </label>
    </div>
  </div>
  <div class="w-full sm:w-64 space-y-1 text-xs font-semibold">
    <div class="flex justify-between text-slate-600">
      <span>Subtotal Bruto:</span>
      <span class="font-mono">{formatRupiah(subtotalBruto)}</span>
    </div>
    {#if totalDiscount > 0}
      <div class="flex justify-between text-emerald-600">
        <span>Diskon PBF:</span>
        <span class="font-mono">- {formatRupiah(totalDiscount)}</span>
      </div>
    {/if}
    {#if taxIncluded}
      <div class="flex justify-between text-slate-600">
        <span>PPN 11%:</span>
        <span class="font-mono">{formatRupiah(taxAmount)}</span>
      </div>
    {/if}
    <div class="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
      <span>Grand Total:</span>
      <span class="font-mono text-brand-blue">{formatRupiah(grandTotal)}</span>
    </div>
  </div>
</div>
