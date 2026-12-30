<script lang="ts">
  let {
    initialBatch = $bindable(""),
    initialExpiry = $bindable(""),
    initialStock = $bindable(100),
    buyPrice = $bindable(1000),
    baseUnit = "TABLET"
  }: {
    initialBatch: string;
    initialExpiry: string;
    initialStock: number;
    buyPrice: number;
    baseUnit: string;
  } = $props();
</script>

<div class="col-span-2 border-t border-slate-100 pt-2 mt-1">
  <span class="text-[11px] font-bold text-slate-500 uppercase">Batch & Saldo Stok Awal</span>
</div>
<div>
  <label for="prod-batch-no" class="font-bold text-slate-700 block mb-1">Nomor Batch Awal <span class="font-normal text-slate-400">(Opsional)</span></label>
  <input
    id="prod-batch-no"
    type="text"
    bind:value={initialBatch}
    placeholder="Kosongkan jika tanpa batch"
    class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono uppercase placeholder:normal-case"
  />
</div>
<div>
  <label for="prod-initial-expiry" class="font-bold text-slate-700 block mb-1">Tanggal Kadaluarsa <span class="font-normal text-slate-400">(Opsional)</span></label>
  <input
    id="prod-initial-expiry"
    type="date"
    bind:value={initialExpiry}
    class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
  />
</div>
<div>
  <label for="prod-initial-stock" class="font-bold text-slate-700 block mb-1">Stok Fisik Awal ({baseUnit})</label>
  <input
    id="prod-initial-stock"
    type="number"
    min="0"
    bind:value={initialStock}
    class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
  />
</div>
<div>
  <label for="prod-buy-price" class="font-bold text-slate-700 block mb-1">Harga Beli HPP ({baseUnit})</label>
  <input
    id="prod-buy-price"
    type="number"
    min="0"
    bind:value={buyPrice}
    class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
  />
</div>
