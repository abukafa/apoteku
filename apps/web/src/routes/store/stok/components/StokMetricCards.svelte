<script lang="ts">
  import { Package, Scale, AlertTriangle } from "lucide-svelte";
  import { RupiahSign, CircleRupiahSign } from "$lib/components/icons";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { OpnameDiscrepancySummary } from "../types";

  let {
    totalItemsCount = 0,
    totalInventoryValue = 0,
    opnameSummary = {
      totalChecked: 0,
      discrepancyCount: 0,
      lossCount: 0,
      gainCount: 0,
      matchCount: 0,
      totalLossValue: 0,
      totalGainValue: 0,
      netValueDiff: 0
    },
    lowStockCount = 0,
    expiringBatchesCount = 0,
    hasCriticalExpiry = false,
    normalizedExpiryDays = 90,
    canPerformOpname = true,
    onAuditClick,
    onAlertClick
  }: {
    totalItemsCount: number;
    totalInventoryValue: number;
    opnameSummary: OpnameDiscrepancySummary;
    lowStockCount: number;
    expiringBatchesCount: number;
    hasCriticalExpiry: boolean;
    normalizedExpiryDays: number;
    canPerformOpname?: boolean;
    onAuditClick?: () => void;
    onAlertClick?: () => void;
  } = $props();
</script>

<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
  <MetricCard
    title="Total Item Obat"
    value="{totalItemsCount} SKU"
    subtext="Katalog aktif multi-cabang"
    icon={Package}
    variant="brand"
  />
  <MetricCard
    title="Nilai Inventori"
    value={formatRupiah(totalInventoryValue, false)}
    subtext="Valuasi HPP saldo sistem"
    icon={CircleRupiahSign}
    variant="default"
  />
  <MetricCard
    title="Selisih Stok Opname"
    value="{opnameSummary.discrepancyCount} Batch"
    subtext="Net: {formatRupiah(opnameSummary.netValueDiff)}"
    icon={Scale}
    variant={opnameSummary.netValueDiff < 0 ? "danger" : "warning"}
    alertActionText={canPerformOpname ? "Audit Selisih" : undefined}
    onAlertClick={canPerformOpname ? onAuditClick : undefined}
  />
  <MetricCard
    title="Defekta & ED"
    value="{lowStockCount} &bull; {expiringBatchesCount} ED"
    subtext="FEFO Alert (&le; {normalizedExpiryDays} hr)"
    icon={AlertTriangle}
    variant={hasCriticalExpiry ? "danger" : "warning"}
    alertActionText="Cek Alert"
    onAlertClick={onAlertClick}
  />
</div>
