<script lang="ts">
  import { formatRupiah } from "@apoteku/core";

  let {
    subtotalBruto = 0,
    totalDiscount = 0,
    taxIncluded = $bindable(true),
    taxAmount = 0,
    grandTotal = 0,
    mode = "credit"
  }: {
    subtotalBruto: number;
    totalDiscount: number;
    taxIncluded: boolean;
    taxAmount: number;
    grandTotal: number;
    mode?: "credit" | "direct";
  } = $props();
</script>

<div class="flex flex-col sm:flex-row justify-between items-start gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
  <div class="text-[11px] text-slate-500 space-y-1">
    {#if mode === "direct"}
      <div>• Pembelian langsung otomatis berstatus Lunas &amp; langsung tercatat pada Arus Kas.</div>
    {:else}
      <div>• Tanggal jatuh tempo dihitung otomatis sesuai TOP distributor PBF.</div>
    {/if}
    <div>• Nomor batch &amp; kadaluarsa langsung masuk ke stok FEFO cabang penerima.</div>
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
