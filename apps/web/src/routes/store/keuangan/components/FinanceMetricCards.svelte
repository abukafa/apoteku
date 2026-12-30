<script lang="ts">
  import { Wallet, ArrowDownLeft, ArrowUpRight, TrendingUp, TrendingDown } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { FinanceState } from "../financeController.svelte";

  let { finance }: { finance: FinanceState } = $props();
</script>

<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
  <MetricCard
    title="Saldo Kas & Bank"
    value={formatRupiah(finance.currentBalance, false)}
    subtext={finance.bankBalance > 0
      ? `Laci: ${formatRupiah(finance.kasLaci)} • Bank: ${formatRupiah(finance.bankBalance)}`
      : `Saldo Kasir: ${formatRupiah(finance.kasLaci)}`}
    icon={Wallet}
    variant="brand"
  />
  <MetricCard
    title="Total Kas Masuk (IN)"
    value={formatRupiah(finance.totalCashIn, false)}
    subtext="{finance.branchCashEntries.filter((e) => e.type === 'IN').length} Mutasi penerimaan"
    icon={ArrowDownLeft}
    variant="success"
  />
  <MetricCard
    title="Kas Keluar (OUT)"
    value={formatRupiah(finance.totalCashOut, false)}
    subtext="{finance.branchCashEntries.filter((e) => e.type === 'OUT').length} Beban & pembayaran"
    icon={ArrowUpRight}
    variant="warning"
  />
  <MetricCard
    title="Kas Bersih (Net)"
    value={formatRupiah(finance.totalCashIn - finance.totalCashOut, false)}
    subtext="Selisih kas masuk vs keluar"
    icon={(finance.totalCashIn - finance.totalCashOut) > 0 ? TrendingUp : TrendingDown}
    variant={(finance.totalCashIn - finance.totalCashOut) > 0 ? "brand" : "danger"}
  />
</div>
