<script lang="ts">
  import { Stethoscope, Clock, ShoppingCart } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { SalesState } from "../salesController.svelte";
    import { RupiahSign } from "$lib/components/icons";

  let { sales }: { sales: SalesState } = $props();
</script>

{#if !sales.isCashier}
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <MetricCard
      title="Penjualan Hari Ini"
      value={formatRupiah(sales.summary.totalSalesToday, false)}
      subtext={`Saldo Kasir: ${formatRupiah(sales.summary.cashInDrawer)}`}
      icon={RupiahSign}
      variant="brand"
    />
    <MetricCard
      title="Resep Dokter"
      value={`${sales.summary.totalPrescriptions} Resep`}
      subtext="Hari ini • Klinis (Tuslah & Embalase)"
      icon={Stethoscope}
      variant="brand"
    />
    <MetricCard
      title="Piutang (Tempo)"
      value={formatRupiah(sales.summary.unpaidReceivables, false)}
      subtext="Klinik, Bidan, & Pasien"
      icon={Clock}
      variant="warning"
    />
    <MetricCard
      title="Omzet Bulan Ini"
      value={formatRupiah(sales.summary.totalSalesMonth, false)}
      subtext={`Rata-rata: ${formatRupiah(sales.summary.averageBasketSize)}`}
      icon={ShoppingCart}
      variant="success"
    />
  </div>
{/if}
